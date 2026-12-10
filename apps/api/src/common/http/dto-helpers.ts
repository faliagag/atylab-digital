import { Transform } from 'class-transformer';
import { ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { isValidRut } from '@atylab/validation';

/** Recorta espacios; cadena vacía ⇒ undefined (campo opcional no informado). */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
export const TrimToNull = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value,
  );

@ValidatorConstraint({ name: 'rut' })
export class RutConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return (
      value === undefined ||
      value === null ||
      value === '' ||
      (typeof value === 'string' && isValidRut(value))
    );
  }
  defaultMessage() {
    return 'RUT inválido';
  }
}

export const PHONE_REGEX = /^[+\d\s()-]{6,30}$/;
