(() => {
  "use strict";

  const displayEl = document.getElementById("display");
  const previewEl = document.getElementById("preview");
  const historyEl = document.getElementById("history");
  const emptyEl = document.getElementById("empty");
  const OPS = "+−×÷";

  let expr = "";
  let justEvaluated = false;
  let history = [];

  // ---------- Parser (no eval) ----------
  function tokenize(src) {
    const tokens = [];
    const re = /\s*(\d+\.?\d*|\.\d+|[+−×÷^()%√π])/y;
    let m, pos = 0;
    while (pos < src.length) {
      re.lastIndex = pos;
      m = re.exec(src);
      if (!m) throw new Error("Invalid input");
      tokens.push(m[1]);
      pos = re.lastIndex;
    }
    return tokens;
  }

  function evaluate(src) {
    const t = tokenize(src);
    let i = 0;
    const peek = () => t[i];
    const isNum = (x) => x !== undefined && /^[\d.]/.test(x);
    const startsValue = (x) => isNum(x) || x === "π" || x === "√" || x === "(";

    function expression() {
      let v = term();
      while (peek() === "+" || peek() === "−") {
        const op = t[i++];
        const r = term();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    function term() {
      let v = unary();
      while (peek() === "×" || peek() === "÷" || startsValue(peek())) {
        if (startsValue(peek())) { v *= unary(); continue; } // implicit: 2π, 3(4+1)
        const op = t[i++];
        const r = unary();
        if (op === "÷" && r === 0) throw new Error("Can't divide by zero");
        v = op === "×" ? v * r : v / r;
      }
      return v;
    }
    function unary() {
      if (peek() === "−") { i++; return -unary(); }
      if (peek() === "+") { i++; return unary(); }
      return power();
    }
    function power() {
      const base = postfix();
      if (peek() === "^") { i++; return Math.pow(base, unary()); }
      return base;
    }
    function postfix() {
      let v = primary();
      while (peek() === "%") { i++; v /= 100; }
      return v;
    }
    function primary() {
      const tok = t[i++];
      if (tok === undefined) throw new Error("Incomplete expression");
      if (isNum(tok)) return parseFloat(tok);
      if (tok === "π") return Math.PI;
      if (tok === "√") {
        const v = primary();
        if (v < 0) throw new Error("Can't take root of a negative");
        return Math.sqrt(v);
      }
      if (tok === "(") {
        const v = expression();
        if (t[i++] !== ")") throw new Error("Missing )");
        return v;
      }
      throw new Error("Invalid input");
    }

    const result = expression();
    if (i < t.length) throw new Error("Invalid input");
    return result;
  }

  function format(n) {
    if (!Number.isFinite(n)) throw new Error("Result too large");
    const rounded = Number(n.toPrecision(12));
    const abs = Math.abs(rounded);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-9)) return rounded.toExponential(6).replace(/\.?0+e/, "e");
    return String(rounded);
  }

  function closeParens(s) {
    const open = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
    return open > 0 ? s + ")".repeat(open) : s;
  }

  // ---------- UI ----------
  function render(error) {
    displayEl.classList.toggle("error", !!error);
    if (error) {
      displayEl.textContent = error;
      previewEl.textContent = expr;
      return;
    }
    displayEl.textContent = expr === "" ? "0" : expr;
    displayEl.scrollLeft = displayEl.scrollWidth;
    if (!justEvaluated && expr !== "" && /[+−×÷^()%√]/.test(expr)) {
      try { previewEl.textContent = "= " + format(evaluate(closeParens(expr))); }
      catch { previewEl.textContent = ""; }
    } else if (!justEvaluated) {
      previewEl.textContent = "";
    }
  }

  function currentNumber() {
    const m = expr.match(/[\d.]+$/);
    return m ? m[0] : "";
  }

  function input(key) {
    const last = expr.slice(-1);

    if (key === "clear") { expr = ""; justEvaluated = false; previewEl.textContent = ""; return render(); }
    if (key === "back") {
      if (justEvaluated) { expr = ""; justEvaluated = false; previewEl.textContent = ""; return render(); }
      expr = expr.endsWith("√(") ? expr.slice(0, -2) : expr.slice(0, -1);
      return render();
    }
    if (key === "equals") return calculate();

    const afterResult = justEvaluated;
    if (afterResult && (OPS.includes(key) || key === "%" || key === "^2")) {
      justEvaluated = false; // keep chaining from the last answer
    } else if (afterResult) {
      expr = ""; justEvaluated = false; previewEl.textContent = "";
    }
    const prev = expr.slice(-1);

    if (/^\d$/.test(key)) {
      expr += key;
    } else if (key === ".") {
      if (currentNumber().includes(".")) return;
      expr += /[\d]$/.test(prev) ? "." : "0.";
    } else if (OPS.includes(key)) {
      if (expr === "" && key !== "−") return;
      if (prev === "(" && key !== "−") return;
      if (OPS.includes(prev)) expr = expr.slice(0, -1);
      expr += key;
    } else if (key === "sqrt") {
      expr += "√(";
    } else if (key === "π") {
      expr += "π";
    } else if (key === "(") {
      expr += "(";
    } else if (key === ")") {
      const open = (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;
      if (open <= 0 || OPS.includes(prev) || prev === "(") return;
      expr += ")";
    } else if (key === "%" || key === "^2") {
      if (!/[\d)π%]$/.test(prev)) return;
      expr += key;
    }
    render();
  }

  function calculate() {
    if (expr === "") return;
    const source = closeParens(expr);
    try {
      const result = format(evaluate(source));
      addHistory(source, result);
      previewEl.textContent = source + " =";
      expr = result.startsWith("-") ? result.replace("-", "−") : result;
      justEvaluated = true;
      render();
    } catch (e) {
      render(e.message);
    }
  }

  // ---------- History ----------
  function saveHistory() {
    try { localStorage.setItem("calc-history", JSON.stringify(history)); } catch {}
  }
  function loadHistory() {
    try { history = JSON.parse(localStorage.getItem("calc-history")) || []; } catch { history = []; }
  }
  function addHistory(exp, res) {
    history.unshift({ exp, res });
    history = history.slice(0, 20);
    saveHistory();
    renderHistory();
  }
  function renderHistory() {
    historyEl.textContent = "";
    emptyEl.hidden = history.length > 0;
    history.forEach((h) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.innerHTML = '<span class="exp"></span><span class="res"></span>';
      b.querySelector(".exp").textContent = h.exp;
      b.querySelector(".res").textContent = "= " + h.res;
      b.addEventListener("click", () => {
        expr = h.res.replace("-", "−");
        justEvaluated = true;
        previewEl.textContent = h.exp + " =";
        render();
      });
      li.appendChild(b);
      historyEl.appendChild(li);
    });
  }
  document.getElementById("clear-history").addEventListener("click", () => {
    history = []; saveHistory(); renderHistory();
  });

  // ---------- Events ----------
  document.getElementById("keys").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-key]");
    if (btn) input(btn.dataset.key);
  });

  const keyMap = { "*": "×", "/": "÷", "-": "−", "p": "π", "r": "sqrt", "Enter": "equals", "=": "equals",
                   "Backspace": "back", "Escape": "clear", "Delete": "clear" };
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let key = keyMap[e.key] || e.key;
    const valid = /^[\d.+()%^]$/.test(key) || ["×","÷","−","π","sqrt","equals","back","clear"].includes(key);
    if (!valid) return;
    if (key === "^") key = "^"; // typed power
    e.preventDefault();
    if (key === "^") {
      if (/[\d)π%]$/.test(expr)) { if (justEvaluated) justEvaluated = false; expr += "^"; render(); }
      return;
    }
    input(key);
    const btn = document.querySelector(`button[data-key="${CSS.escape(key)}"]`);
    if (btn) { btn.classList.add("pressed"); setTimeout(() => btn.classList.remove("pressed"), 90); }
  });

  loadHistory();
  renderHistory();
  render();
})();
