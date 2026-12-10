import { HttpException, HttpStatus } from '@nestjs/common';

/** Error de negocio con código estable consumible por el frontend. */
export class BusinessError extends HttpException {
  constructor(
    code: string,
    message: string,
    status: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY,
    details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export class ConcurrencyError extends BusinessError {
  constructor() {
    super(
      'CONFLICTO_VERSION',
      'El registro fue modificado por otro usuario. Recargue los datos antes de guardar.',
      HttpStatus.CONFLICT,
    );
  }
}
