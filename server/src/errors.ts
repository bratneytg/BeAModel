/** Error con mensaje pensado para la persona que usa la app. Los demás errores se ocultan tras un texto genérico. */
export class AppError extends Error { constructor(public status: number, message: string, public code = '') { super(message); } }
export const notFound = () => new AppError(404, 'No existe o se borró.');
export const need = <T>(v: T | undefined | null): T => { if (v === undefined || v === null) throw notFound(); return v; };
