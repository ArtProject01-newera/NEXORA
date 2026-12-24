import React, { useState } from 'react';

export const CalculatorApp: React.FC = () => {
  const [display, setDisplay] = useState('0');
  const [prev, setPrev] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [waitingNext, setWaitingNext] = useState(false);

  const inputDigit = (d: string) => {
    if (waitingNext) {
      setDisplay(d === '.' ? '0.' : d);
      setWaitingNext(false);
      return;
    }
    if (d === '.' && display.includes('.')) return;
    setDisplay(display === '0' && d !== '.' ? d : display + d);
  };

  const compute = (a: number, b: number, operator: string) => {
    if (operator === '+') return a + b;
    if (operator === '−') return a - b;
    if (operator === '×') return a * b;
    if (operator === '÷') return b === 0 ? 0 : a / b;
    return b;
  };

  const handleOp = (nextOp: string) => {
    const val = parseFloat(display);
    if (prev === null) {
      setPrev(val);
    } else if (op && !waitingNext) {
      const res = compute(prev, val, op);
      setPrev(res);
      setDisplay(String(Number(res.toPrecision(10))));
    }
    setOp(nextOp);
    setWaitingNext(true);
  };

  const equals = () => {
    if (prev === null || !op) return;
    const res = compute(prev, parseFloat(display), op);
    setDisplay(String(Number(res.toPrecision(10))));
    setPrev(null);
    setOp(null);
    setWaitingNext(true);
  };

  const clear = () => {
    setDisplay('0');
    setPrev(null);
    setOp(null);
    setWaitingNext(false);
  };

  const keys = [
    ['C', '±', '%', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '−'],
    ['1', '2', '3', '+'],
    ['0', '.', '⌫', '='],
  ];

  const onPress = (k: string) => {
    if (/^[0-9.]$/.test(k)) return inputDigit(k);
    if (k === 'C') return clear();
    if (k === '⌫') return setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'));
    if (k === '±') return setDisplay((d) => String(-parseFloat(d)));
    if (k === '%') return setDisplay((d) => String(parseFloat(d) / 100));
    if (k === '=') return equals();
    handleOp(k);
  };

  return (
    <div className="flex h-full flex-col bg-white/20 p-4 dark:bg-[#080b1c]/20">
      <div className="hd-glass-tile mb-3 flex min-h-[5.25rem] flex-col items-end justify-end rounded-2xl px-4 py-3">
        <div className="font-mono-tabular h-4 text-xs text-slate-500 dark:text-slate-300/80">
          {prev !== null && op ? `${prev} ${op}` : ''}
        </div>
        <div className="font-mono-tabular w-full truncate text-right text-3xl font-semibold">
          {display}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-4 gap-2">
        {keys.flat().map((k) => {
          const isOp = ['÷', '×', '−', '+'].includes(k);
          const isEq = k === '=';
          return (
            <button
              key={k}
              type="button"
              onClick={() => onPress(k)}
              className={`font-mono-tabular hd-press-glow rounded-2xl border text-base font-medium transition-colors ${
                isEq
                  ? 'border-sky-300/60 bg-gradient-to-br from-[#1677ff] to-[#38bdf8] text-white shadow-[0_6px_18px_rgba(22,119,255,0.32)] hover:brightness-105'
                  : isOp
                  ? 'border-sky-400/35 bg-sky-500/20 text-slate-900 hover:bg-sky-500/30 dark:bg-sky-400/18 dark:text-sky-100 dark:hover:bg-sky-400/28'
                  : 'border-white/35 bg-white/35 text-slate-900 hover:bg-white/55 dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/18'
              }`}
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
};
