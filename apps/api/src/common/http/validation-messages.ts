import { BadRequestException, type ValidationError } from '@nestjs/common';

/**
 * Traduce al español los mensajes por defecto de class-validator. Los mensajes
 * personalizados (definidos en los DTO) se conservan tal cual.
 */
const ES: Record<string, (c: string[]) => string> = {
  isDefined: () => 'es obligatorio',
  isNotEmpty: () => 'es obligatorio',
  isString: () => 'debe ser texto',
  isInt: () => 'debe ser un número entero',
  isNumber: () => 'debe ser un número',
  isNumberString: () => 'debe ser un número',
  isDecimal: () => 'debe ser un número decimal',
  isBoolean: () => 'debe ser verdadero o falso',
  isEmail: () => 'debe ser un correo electrónico válido',
  isUUID: () => 'debe ser un identificador válido',
  isDateString: () => 'debe ser una fecha válida',
  isISO8601: () => 'debe ser una fecha válida',
  isDate: () => 'debe ser una fecha válida',
  isEnum: () => 'tiene un valor no permitido',
  isIn: () => 'tiene un valor no permitido',
  isArray: () => 'debe ser una lista',
  isObject: () => 'debe ser un objeto',
  isUrl: () => 'debe ser una URL válida',
  isPositive: () => 'debe ser mayor que cero',
  min: (c) => `debe ser mayor o igual a ${c[0]}`,
  max: (c) => `debe ser menor o igual a ${c[0]}`,
  minLength: (c) => (c[0] === '1' ? 'es obligatorio' : `debe tener al menos ${c[0]} caracteres`),
  maxLength: (c) => `debe tener como máximo ${c[0]} caracteres`,
  length: (c) => `debe tener entre ${c[0]} y ${c[1]} caracteres`,
  arrayMinSize: (c) => `debe tener al menos ${c[0]} elemento(s)`,
  arrayMaxSize: (c) => `debe tener como máximo ${c[0]} elemento(s)`,
  arrayNotEmpty: () => 'debe tener al menos un elemento',
  matches: () => 'tiene un formato inválido',
  whitelistValidation: () => 'no es un campo permitido',
};

function walk(errors: ValidationError[], parent: string, out: string[]) {
  for (const e of errors) {
    const path = parent ? `${parent}.${e.property}` : e.property;
    for (const [key, msg] of Object.entries(e.constraints ?? {})) {
      const isDefault =
        msg.startsWith(`${e.property} `) || msg.startsWith(`property ${e.property} `);
      const t = ES[key];
      if (!isDefault) out.push(parent ? `${parent}.${msg}` : msg);
      else out.push(`${path} ${t ? t(constraintArgs(msg)) : 'tiene un valor inválido'}`);
    }
    if (e.children?.length) walk(e.children, path, out);
  }
}

/** Extrae los números del mensaje por defecto (p. ej. "longer than or equal to 3"). */
function constraintArgs(msg: string): string[] {
  return msg.match(/-?\d+(\.\d+)?/g) ?? [];
}

export function validationExceptionFactory(errors: ValidationError[]) {
  const out: string[] = [];
  walk(errors, '', out);
  return new BadRequestException(out);
}
