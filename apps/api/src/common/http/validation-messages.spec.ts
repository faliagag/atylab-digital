import { Type } from 'class-transformer';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
  validateSync,
} from 'class-validator';
import { describe, expect, it } from 'vitest';
import { validationExceptionFactory } from './validation-messages';

class Item {
  @IsString() @MinLength(1) label!: string;
  @Matches(/^[a-z]+$/, { message: 'Identificador: sólo minúsculas' }) key!: string;
}
class Body {
  @IsString() @MaxLength(3) name!: string;
  @ValidateNested({ each: true }) @Type(() => Item) items!: Item[];
}

describe('mensajes de validación en español', () => {
  it('traduce los mensajes por defecto y conserva los personalizados', () => {
    const b = Object.assign(new Body(), {
      name: 'demasiado',
      items: [Object.assign(new Item(), { label: '', key: 'X1' })],
    });
    const res = validationExceptionFactory(validateSync(b)).getResponse() as { message: string[] };
    expect(res.message).toEqual([
      'name debe tener como máximo 3 caracteres',
      'items.0.label es obligatorio',
      'items.0.Identificador: sólo minúsculas',
    ]);
  });
});
