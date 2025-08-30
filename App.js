import React, { useState } from "react";
import "./App.css";
/* global BigInt */

// gcd for BigInt
function bigIntGcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

class Rational {
  constructor(num, den = 1n) {
    if (den === 0n) throw new Error("Zero denominator");
    if (den < 0n) { num = -num; den = -den; }
    if (num === 0n) { this.num = 0n; this.den = 1n; return; }
    const g = bigIntGcd(num < 0n ? -num : num, den);
    this.num = num / g;
    this.den = den / g;
  }
  static zero() { return new Rational(0n, 1n); }
  static one() { return new Rational(1n, 1n); }
  add(o) { return new Rational(this.num * o.den + o.num * this.den, this.den * o.den); }
  sub(o) { return new Rational(this.num * o.den - o.num * this.den, this.den * o.den); }
  mul(o) { return new Rational(this.num * o.num, this.den * o.den); }
  div(o) { if (o.num === 0n) throw new Error("Divide by zero"); return new Rational(this.num * o.den, this.den * o.num); }
  neg() { return new Rational(-this.num, this.den); }
  equals(o) { return this.num === o.num && this.den === o.den; }
  toString() { return this.den === 1n ? this.num.toString() : `${this.num.toString()}/${this.den.toString()}`; }
}

function parseInBase(str, base) {
  const s = String(str).trim().toLowerCase();
  if (s.length === 0) return 0n;
  let sign = 1n, i = 0;
  if (s[0] === '-') { sign = -1n; i = 1; }
  let val = 0n;
  for (; i < s.length; ++i) {
    const c = s[i];
    let d;
    if (c >= "0" && c <= "9") d = BigInt(c.charCodeAt(0) - 48);
    else if (c >= "a" && c <= "z") d = BigInt(10 + (c.charCodeAt(0) - 97));
    else throw new Error("Invalid digit in value: " + c);
    if (d >= BigInt(base)) throw new Error(`Digit ${c} >= base ${base}`);
    val = val * BigInt(base) + d;
  }
  return sign * val;
}

function polyMul(A, B) {
  const R = new Array(A.length + B.length - 1).fill(null).map(() => Rational.zero());
  for (let i = 0; i < A.length; ++i) {
    for (let j = 0; j < B.length; ++j) {
      R[i + j] = R[i + j].add(A[i].mul(B[j]));
    }
  }
  return R;
}

function lagrangeAtZero(points) {
  const k = points.length;
  let total = Rational.zero();
  for (let i = 0; i < k; ++i) {
    const xi = points[i][0];
    const yi = new Rational(points[i][1]);
    let num = Rational.one();
    let den = Rational.one();
    for (let j = 0; j < k; ++j) {
      if (j === i) continue;
      const xj = points[j][0];
      num = num.mul(new Rational(-xj));
      den = den.mul(new Rational(xi - xj));
    }
    total = total.add(yi.mul(num.div(den)));
  }
  return total;
}

function lagrangeCoeffs(points) {
  const k = points.length;
  let result = new Array(k).fill(null).map(() => Rational.zero());
  for (let i = 0; i < k; ++i) {
    const xi = points[i][0];
    const yi = new Rational(points[i][1]);
    let numer = [Rational.one()];
    let denom = Rational.one();
    for (let j = 0; j < k; ++j) {
      if (j === i) continue;
      const xj = points[j][0];
      numer = polyMul(numer, [new Rational(-xj), Rational.one()]);
      denom = denom.mul(new Rational(xi - xj));
    }
    const scale = yi.div(denom);
    for (let d = 0; d < numer.length; ++d) {
      result[d] = result[d].add(numer[d].mul(scale));
    }
  }
  return result;
}

function evalPoly(coeffs, xBig) {
  let res = Rational.zero();
  let xPow = Rational.one();
  const xR = new Rational(xBig);
  for (let i = 0; i < coeffs.length; ++i) {
    res = res.add(coeffs[i].mul(xPow));
    xPow = xPow.mul(xR);
  }
  return res;
}

function combinations(arr, k) {
  const out = [];
  const n = arr.length;
  const comb = [];
  function rec(start, depth) {
    if (depth === 0) { out.push(comb.slice()); return; }
    for (let i = start; i <= n - depth; ++i) {
      comb.push(arr[i]);
      rec(i + 1, depth - 1);
      comb.pop();
    }
  }
  rec(0, k);
  return out;
}

export default function App() {
  const [message, setMessage] = useState("");
  const [lastSecret, setLastSecret] = useState(null);

  const runTestFile = async (fileName) => {
    setMessage("Running...");
    setLastSecret(null);
    try {
      const res = await fetch(`/${fileName}`);
      if (!res.ok) throw new Error("Failed to fetch " + fileName);
      const root = await res.json();
      const { shares, k } = parseInput(root);
      const out = analyzeShares(shares, k);
      if (out.invalid.length > 0) {
        setMessage("Data is wrong");
      } else {
        setMessage("0");
      }
      setLastSecret(out.secretString);
    } catch (err) {
      console.error(err);
      setMessage("Error: " + err.message);
    }
  };

  function parseInput(root) {
    if (root.keys) {
      const k = Number(root.keys.k);
      const keys = Object.keys(root).filter((s) => s !== "keys");
      const idxs = keys
        .map((s) => ({ raw: s, idx: parseInt(s, 10) }))
        .filter((o) => !Number.isNaN(o.idx))
        .sort((a, b) => a.idx - b.idx)
        .map((o) => o.raw);
      const shares = idxs.map((keyStr) => {
        const obj = root[keyStr];
        if (!obj || !obj.base || obj.value == null) throw new Error("Entry " + keyStr + " missing base/value");
        const base = parseInt(String(obj.base), 10);
        const y = parseInBase(String(obj.value), base);
        const x = BigInt(parseInt(keyStr, 10));
        return [x, y];
      });
      return { shares, k };
    } else if (root.shares && root.k) {
      const k = Number(root.k);
      const shares = root.shares.map((s) => {
        const x = BigInt(s.x);
        const y = typeof s.y === "string" ? BigInt(s.y) : BigInt(s.y);
        return [x, y];
      });
      return { shares, k };
    } else {
      throw new Error("Unsupported JSON format");
    }
  }

  function analyzeShares(shares, k) {
    const n = shares.length;
    if (k > n) throw new Error("k > number of shares");

    const combs = combinations(shares, k);
    const secretCounts = new Map();
    const candidatePolys = new Map();
    for (const comb of combs) {
      try {
        const s = lagrangeAtZero(comb);
        const key = s.toString();
        secretCounts.set(key, (secretCounts.get(key) || 0) + 1);
        if (!candidatePolys.has(key)) {
          candidatePolys.set(key, lagrangeCoeffs(comb));
        }
      } catch (err) {}
    }
    if (secretCounts.size === 0) throw new Error("No candidate secrets found");

    let bestKey = null; let bestCount = -1;
    for (const [kstr, cnt] of secretCounts.entries()) {
      if (cnt > bestCount) { bestCount = cnt; bestKey = kstr; }
    }
    const bestCoeffs = candidatePolys.get(bestKey);

    const invalid = [];
    for (const [x, y] of shares) {
      const val = evalPoly(bestCoeffs, x);
      const matches = (val.den === 1n && val.num === y) || (val.num === y * val.den);
      if (!matches) invalid.push([x.toString(), y.toString()]);
    }
    return { secretString: bestKey, invalid, bestCoeffs };
  }

  return (
    <div style={{ padding: 20, fontFamily: "system-ui, Arial", textAlign: "center" }}>
      <h2 style={{ textAlign: "center" }}>Shamir Secret Validator</h2>
      
      <div style={{ marginBottom: 12, textAlign: "center" }}>
        <button onClick={() => runTestFile("test1.json")} style={{ marginRight: 8 }}>Run test1.json</button>
        <button onClick={() => runTestFile("test2.json")}>Run test2.json</button>
      </div>

      <div style={{ marginTop: 10, background: "#f6f7fb", padding: 12, borderRadius: 6, textAlign: "left" }}>
        <div><strong>Result:</strong> {message}</div>
        {lastSecret && <div style={{ marginTop: 6 }}><strong>Secret (a0):</strong> {lastSecret}</div>}
        <div style={{ marginTop: 8, color: "#666", fontSize: 13 }}>
          Note: if result = <code>0</code> then all shares are valid. If result = <code>Data is wrong</code> one or more shares do not match the recovered polynomial.
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <h4>Paste custom JSON (same formats accepted)</h4>
        <CustomRunner setMessage={setMessage} setLastSecret={setLastSecret} analyzeShares={analyzeShares} />
      </div>
    </div>
  );
}

function CustomRunner({ setMessage, setLastSecret, analyzeShares }) {
  const [txt, setTxt] = useState("");

  const run = () => {
    setMessage("Running...");
    setLastSecret(null);
    try {
      const root = JSON.parse(txt);
      let parsed;
      if (root.keys) {
        const k = Number(root.keys.k);
        const keys = Object.keys(root).filter((s) => s !== "keys");
        const idxs = keys
          .map((s) => ({ raw: s, idx: parseInt(s, 10) }))
          .filter((o) => !Number.isNaN(o.idx))
          .sort((a, b) => a.idx - b.idx)
          .map((o) => o.raw);
        const shares = idxs.map((keyStr) => {
          const obj = root[keyStr];
          if (!obj || !obj.base || obj.value == null) throw new Error("Entry " + keyStr + " missing base/value");
          const base = parseInt(String(obj.base), 10);
          const y = parseInBase(String(obj.value), base);
          const x = BigInt(parseInt(keyStr, 10));
          return [x, y];
        });
        parsed = { shares, k };
      } else if (root.shares && root.k) {
        const k = Number(root.k);
        const shares = root.shares.map((s) => [BigInt(s.x), typeof s.y === "string" ? BigInt(s.y) : BigInt(s.y)]);
        parsed = { shares, k };
      } else {
        throw new Error("Unsupported JSON format");
      }

      const out = analyzeShares(parsed.shares, parsed.k);
      if (out.invalid.length > 0) {
        setMessage("Data is wrong");
      } else {
        setMessage("0");
      }
      setLastSecret(out.secretString);
    } catch (err) {
      setMessage("Error: " + err.message);
    }
  };

  return (
    <div>
      <textarea
        style={{ width: "100%", minHeight: 160, fontFamily: "monospace" }}
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        placeholder="Paste your JSON here (either 'keys' format or {shares:[...] , k:...})"
      />
      <div style={{ marginTop: 8, textAlign: "center" }}>
        <button onClick={run}>Run</button>
      </div>
    </div>
  );
}
