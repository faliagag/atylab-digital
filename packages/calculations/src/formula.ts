import DecimalBase from 'decimal.js';

/** Decimal de alta precisión (34 dígitos significativos, redondeo comercial) aislado del global. */
export const Dec = DecimalBase.clone({ precision: 34, rounding: DecimalBase.ROUND_HALF_UP });
export type Dec = InstanceType<typeof Dec>;

export class FormulaError extends Error {
  constructor(
    message: string,
    public readonly position?: number,
  ) {
    super(position === undefined ? message : `${message} (posición ${position + 1})`);
  }
}

type Token =
  | { t: 'num'; v: string; p: number }
  | { t: 'id'; v: string; p: number }
  | { t: 'op'; v: '+' | '-' | '*' | '/' | '^' | '(' | ')' | ','; p: number };

export type Node =
  | { k: 'num'; v: string }
  | { k: 'var'; name: string }
  | { k: 'neg'; arg: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; l: Node; r: Node }
  | { k: 'call'; fn: string; args: Node[] };

const FUNCTIONS: Record<string, { min: number; max: number }> = {
  sqrt: { min: 1, max: 1 },
  abs: { min: 1, max: 1 },
  min: { min: 1, max: 50 },
  max: { min: 1, max: 50 },
  avg: { min: 1, max: 50 },
  round: { min: 1, max: 2 },
  floor: { min: 1, max: 1 },
  ceil: { min: 1, max: 1 },
  ln: { min: 1, max: 1 },
  log10: { min: 1, max: 1 },
  exp: { min: 1, max: 1 },
  pow: { min: 2, max: 2 },
};
const CONSTANTS: Record<string, string> = { pi: '3.141592653589793238462643383279503' };
export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new FormulaError('Número mal formado', i);
      out.push({ t: 'num', v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(c)) {
      out.push({ t: 'op', v: c as never, p: i });
      i++;
      continue;
    }
    throw new FormulaError(`Carácter no permitido «${c}»`, i);
  }
  return out;
}

const BIN_PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };

/** Analiza la expresión (sin eval ni acceso a código): sólo números, variables, + - * / ^, paréntesis y funciones permitidas. */
export function parseFormula(src: string): Node {
  if (src.length > 2000) throw new FormulaError('La fórmula supera 2000 caracteres');
  const toks = tokenize(src);
  let pos = 0;
  const peek = () => toks[pos];
  const expectOp = (v: string) => {
    const tk = toks[pos];
    if (!tk || tk.t !== 'op' || tk.v !== v)
      throw new FormulaError(`Se esperaba «${v}»`, tk?.p ?? src.length);
    pos++;
  };
  function primary(): Node {
    const tk = toks[pos++];
    if (!tk) throw new FormulaError('Expresión incompleta', src.length);
    if (tk.t === 'num') return { k: 'num', v: tk.v };
    if (tk.t === 'id') {
      const nx = peek();
      if (nx?.t === 'op' && nx.v === '(') {
        const fn = tk.v.toLowerCase();
        const spec = FUNCTIONS[fn];
        if (!spec) throw new FormulaError(`Función no permitida «${tk.v}»`, tk.p);
        pos++;
        const args: Node[] = [];
        if (!(peek()?.t === 'op' && peek()!.v === ')')) {
          args.push(expr(0));
          while (peek()?.t === 'op' && peek()!.v === ',') {
            pos++;
            args.push(expr(0));
          }
        }
        expectOp(')');
        if (args.length < spec.min || args.length > spec.max)
          throw new FormulaError(
            `La función ${fn} recibe ${spec.min === spec.max ? spec.min : `${spec.min} a ${spec.max}`} argumento(s)`,
            tk.p,
          );
        return { k: 'call', fn, args };
      }
      if (CONSTANTS[tk.v.toLowerCase()]) return { k: 'num', v: CONSTANTS[tk.v.toLowerCase()] };
      return { k: 'var', name: tk.v };
    }
    if (tk.v === '(') {
      const e = expr(0);
      expectOp(')');
      return e;
    }
    if (tk.v === '-') return { k: 'neg', arg: expr(3) };
    if (tk.v === '+') return expr(3);
    throw new FormulaError(`Símbolo inesperado «${tk.v}»`, tk.p);
  }
  function expr(minPrec: number): Node {
    let left = primary();
    for (;;) {
      const tk = peek();
      if (!tk || tk.t !== 'op' || !(tk.v in BIN_PREC)) break;
      const prec = BIN_PREC[tk.v];
      if (prec < minPrec) break;
      pos++;
      // ^ es asociativo a la derecha
      const right = expr(tk.v === '^' ? prec : prec + 1);
      left = { k: 'bin', op: tk.v as never, l: left, r: right };
    }
    return left;
  }
  const ast = expr(0);
  if (pos < toks.length) throw new FormulaError(`Símbolo inesperado «${toks[pos].v}»`, toks[pos].p);
  return ast;
}

/** Variables referenciadas por la expresión, en orden de aparición y sin duplicados. */
export function formulaVariables(node: Node, acc: string[] = []): string[] {
  if (node.k === 'var' && !acc.includes(node.name)) acc.push(node.name);
  if (node.k === 'neg') formulaVariables(node.arg, acc);
  if (node.k === 'bin') {
    formulaVariables(node.l, acc);
    formulaVariables(node.r, acc);
  }
  if (node.k === 'call') node.args.forEach((a) => formulaVariables(a, acc));
  return acc;
}

export function evaluateNode(node: Node, vars: Record<string, Dec>): Dec {
  switch (node.k) {
    case 'num':
      return new Dec(node.v);
    case 'var': {
      const v = vars[node.name];
      if (v === undefined) throw new FormulaError(`Falta el valor de «${node.name}»`);
      return v;
    }
    case 'neg':
      return evaluateNode(node.arg, vars).neg();
    case 'bin': {
      const l = evaluateNode(node.l, vars);
      const r = evaluateNode(node.r, vars);
      if (node.op === '+') return l.add(r);
      if (node.op === '-') return l.sub(r);
      if (node.op === '*') return l.mul(r);
      if (node.op === '/') {
        if (r.isZero()) throw new FormulaError('División por cero');
        return l.div(r);
      }
      if (l.isNeg() && !r.isInteger())
        throw new FormulaError('Potencia fraccionaria de un número negativo');
      if (l.isZero() && r.isNeg()) throw new FormulaError('División por cero');
      return l.pow(r);
    }
    case 'call': {
      const a = node.args.map((x) => evaluateNode(x, vars));
      switch (node.fn) {
        case 'sqrt':
          if (a[0].isNeg()) throw new FormulaError('Raíz cuadrada de un número negativo');
          return a[0].sqrt();
        case 'abs':
          return a[0].abs();
        case 'min':
          return Dec.min(...a);
        case 'max':
          return Dec.max(...a);
        case 'avg':
          return a.reduce((s, x) => s.add(x), new Dec(0)).div(a.length);
        case 'round': {
          const d = a[1] ? a[1].toNumber() : 0;
          if (!Number.isInteger(d) || d < 0 || d > 12)
            throw new FormulaError('round: decimales entre 0 y 12');
          return a[0].toDecimalPlaces(d, Dec.ROUND_HALF_UP);
        }
        case 'floor':
          return a[0].floor();
        case 'ceil':
          return a[0].ceil();
        case 'ln':
        case 'log10':
          if (!a[0].gt(0)) throw new FormulaError(`${node.fn} requiere un valor positivo`);
          return node.fn === 'ln' ? a[0].ln() : a[0].log(10);
        case 'exp':
          return a[0].exp();
        case 'pow':
          return evaluateNode(
            {
              k: 'bin',
              op: '^',
              l: { k: 'num', v: a[0].toString() },
              r: { k: 'num', v: a[1].toString() },
            },
            {},
          );
      }
      throw new FormulaError(`Función no permitida «${node.fn}»`);
    }
  }
}
