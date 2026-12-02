'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Play, Trash2 } from 'lucide-react';
import {
  Segmented,
  WorkbenchFrame,
  WorkbenchHeader,
  WorkbenchSection,
  WorkbenchSplit,
} from '@/components/workbench/Workbench';
import { useCarryStore } from '@/lib/carry-store';

type AlgebraOp = 'simplify' | 'derivative' | 'rationalize' | 'evaluate' | 'solve';

interface HistoryEntry {
  op: AlgebraOp;
  expression: string;
  result: string;
}

const OP_OPTIONS: { value: AlgebraOp; label: string }[] = [
  { value: 'simplify', label: 'Simplify' },
  { value: 'derivative', label: 'd/dx' },
  { value: 'rationalize', label: 'Rationalize' },
  { value: 'evaluate', label: 'Evaluate' },
  { value: 'solve', label: 'Solve = 0' },
];

const EXAMPLES: Record<AlgebraOp, string[]> = {
  simplify: ['(x + 1)^2 - x^2', 'sin(x)^2 + cos(x)^2', '(a*b)/(a*c)'],
  derivative: ['x^3 + 4*x^2 - 5*x', 'sin(x) * cos(x)', 'exp(x) * x^2'],
  rationalize: ['(x + 1)^3', '(2*x - 3)*(x + 4)', '2*x/3 + x/6'],
  evaluate: ['2*x^2 + 3*y - 5', 'sqrt(x^2 + y^2)', 'sin(pi / 4) * x'],
  solve: ['x^2 - 5*x + 6 = 0', '2*x + 7 = 19', 'x^2 + 2*x + 5 = 0'],
};

function equationToPolynomial(expr: string): string {
  const eqIdx = expr.indexOf('=');
  if (eqIdx === -1) return expr;
  const lhs = expr.slice(0, eqIdx).trim();
  const rhs = expr.slice(eqIdx + 1).trim();
  return `(${lhs}) - (${rhs})`;
}

function parseVariableAssignments(raw: string): Record<string, number> {
  const scope: Record<string, number> = {};
  const parts = raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const match = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    if (match) {
      const val = Number(match[2]);
      if (Number.isFinite(val)) {
        scope[match[1]] = val;
      }
    }
  }
  return scope;
}

export default function AlgebraCalcTool() {
  const [op, setOp] = useState<AlgebraOp>('simplify');
  const [expression, setExpression] = useState('(x + 1)^2 - x^2');
  const [diffVar, setDiffVar] = useState('x');
  const [varsInput, setVarsInput] = useState('x = 3, y = 4');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [copied, setCopied] = useState(false);

  const consumeText = useCarryStore((s) => s.consumeText);
  useEffect(() => {
    const carried = consumeText();
    if (!carried) return;
    const t = setTimeout(() => {
      setExpression(carried);
      if (carried.includes('=')) {
        setOp('solve');
      } else if (/^[\d\s+\-*/().%^]+$/.test(carried)) {
        setOp('evaluate');
      }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const compute = useCallback(async () => {
    const trimmed = expression.trim();
    if (!trimmed) {
      setResult('');
      setError('');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const math = await import('mathjs');
      let out = '';

      if (op === 'simplify') {
        out = math.simplify(trimmed).toString();
      } else if (op === 'derivative') {
        const variable = diffVar.trim() || 'x';
        out = math.derivative(trimmed, variable).toString();
      } else if (op === 'rationalize') {
        out = math.rationalize(trimmed).toString();
      } else if (op === 'evaluate') {
        const scope = parseVariableAssignments(varsInput);
        const val = math.evaluate(trimmed, scope);
        out = math.format(val, { precision: 12 });
      } else if (op === 'solve') {
        const polyExpr = equationToPolynomial(trimmed);
        const rat = math.rationalize(polyExpr, {}, true) as {
          coefficients: number[];
          variables: string[];
        };
        const coeffs = rat.coefficients;
        if (!coeffs || coeffs.length < 2) {
          throw new Error('Could not find a linear or quadratic polynomial in the equation.');
        }
        // mathjs rationalize returns coefficients in ascending degree: [c0, c1, c2, ...]
        if (coeffs.length === 2) {
          // c0 + c1*x = 0 -> x = -c0 / c1
          const [c0, c1] = coeffs;
          if (c1 === 0) throw new Error('No variable term found.');
          const root = -c0 / c1;
          const varName = rat.variables?.[0] || 'x';
          out = `${varName} = ${math.format(root, { precision: 10 })}`;
        } else if (coeffs.length === 3) {
          // c0 + c1*x + c2*x^2 = 0
          const [c, b, a] = coeffs;
          const disc = b * b - 4 * a * c;
          const varName = rat.variables?.[0] || 'x';
          if (disc > 0) {
            const r1 = (-b + Math.sqrt(disc)) / (2 * a);
            const r2 = (-b - Math.sqrt(disc)) / (2 * a);
            out = `${varName} = ${math.format(r1, { precision: 10 })},  ${varName} = ${math.format(r2, { precision: 10 })}`;
          } else if (disc === 0) {
            const r = -b / (2 * a);
            out = `${varName} = ${math.format(r, { precision: 10 })} (double root)`;
          } else {
            const real = -b / (2 * a);
            const imag = Math.sqrt(-disc) / (2 * a);
            out = `${varName} = ${math.format(real, { precision: 8 })} ± ${math.format(imag, { precision: 8 })}i`;
          }
        } else {
          // Higher-degree via polynomialRoot
          const roots = math.polynomialRoot(...(coeffs as [number, number, number, ...number[]]));
          const varName = rat.variables?.[0] || 'x';
          out = `${varName} in [${roots
            .map((r) => math.format(r, { precision: 10 }))
            .join(', ')}]`;
        }
      }

      setResult(out);
      setHistory((prev) => [{ op, expression: trimmed, result: out }, ...prev.slice(0, 14)]);
    } catch (err) {
      setError((err as Error).message || 'Could not evaluate expression.');
      setResult('');
    } finally {
      setBusy(false);
    }
  }, [expression, op, diffVar, varsInput]);

  useEffect(() => {
    const t = setTimeout(() => {
      compute();
    }, 0);
    return () => clearTimeout(t);
  }, [compute]);

  const copyResult = () => {
    if (!result) return;
    navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <WorkbenchFrame>
      <WorkbenchHeader
        title="Algebra & Symbolic Calculator"
        subtitle="Simplify expressions, differentiate w.r.t. x, rationalize, evaluate with variables, and solve equations via mathjs"
        icon="Variable"
        meta={op.toUpperCase()}
      />

      <WorkbenchSplit
        left={
          <div className="space-y-4">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)] mb-2">
                Operation
              </div>
              <Segmented<AlgebraOp>
                value={op}
                onChange={(nextOp) => {
                  setOp(nextOp);
                  setExpression(EXAMPLES[nextOp][0]);
                }}
                columns={5}
                options={OP_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-fg)]">
                  {op === 'solve' ? 'Equation (e.g. x^2 - 5*x + 6 = 0)' : 'Expression'}
                </label>
                <button
                  type="button"
                  className="wb-btn-ghost text-xs py-1 px-2"
                  onClick={() => setExpression('')}
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  className="wb-input font-mono"
                  value={expression}
                  onChange={(e) => setExpression(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') compute();
                  }}
                  placeholder="Enter algebraic expression..."
                />
                <button
                  type="button"
                  className="wb-btn-primary shrink-0"
                  disabled={busy}
                  onClick={compute}
                >
                  <Play className="w-3.5 h-3.5" />
                  Compute
                </button>
              </div>
            </div>

            {op === 'derivative' && (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3">
                <label className="font-mono text-xs text-[var(--muted-fg)]">
                  Differentiate with respect to variable
                </label>
                <input
                  className="wb-input font-mono w-20 text-center"
                  value={diffVar}
                  onChange={(e) => setDiffVar(e.target.value)}
                />
              </div>
            )}

            {op === 'evaluate' && (
              <div className="border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5">
                <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)] block">
                  Variable Scope (comma-separated, e.g. x = 3, y = 4)
                </label>
                <input
                  className="wb-input font-mono text-xs"
                  value={varsInput}
                  onChange={(e) => setVarsInput(e.target.value)}
                  placeholder="x = 3, y = 4"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--muted-fg)]">
                Examples for {op}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES[op].map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="wb-btn text-xs py-1 px-2.5 font-mono"
                    onClick={() => setExpression(ex)}
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          </div>
        }
        right={
          <>
            <WorkbenchSection
              title="Symbolic Result"
              right={
                <button
                  type="button"
                  className="wb-btn text-xs py-1 px-2.5"
                  disabled={!result}
                  onClick={copyResult}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              }
            >
              {error ? (
                <div className="border border-[var(--danger)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--danger)]">
                  {error}
                </div>
              ) : (
                <div className="border border-[var(--border-strong)] bg-[var(--bg)] p-4 font-mono text-sm md:text-base break-words min-h-[84px] flex items-center">
                  {result || <span className="text-[var(--muted-fg)] text-xs">Enter an expression to compute.</span>}
                </div>
              )}
            </WorkbenchSection>

            <WorkbenchSection title="Computation Tape">
              {history.length === 0 ? (
                <div className="font-mono text-xs text-[var(--muted-fg)]">No computations yet.</div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-auto scrollbar-thin">
                  {history.map((item, idx) => (
                    <button
                      key={`${item.expression}-${idx}`}
                      type="button"
                      onClick={() => {
                        setOp(item.op);
                        setExpression(item.expression);
                      }}
                      className="w-full text-left border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] p-2.5 font-mono text-xs space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[10px] uppercase text-[var(--muted-fg)]">
                        <span>{item.op}</span>
                        <span>{item.expression}</span>
                      </div>
                      <div className="text-[var(--fg)] font-semibold break-all">= {item.result}</div>
                    </button>
                  ))}
                </div>
              )}
            </WorkbenchSection>
          </>
        }
      />
    </WorkbenchFrame>
  );
}
