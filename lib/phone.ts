// Teléfono de México a 10 dígitos: se aceptan espacios, guiones, paréntesis y la lada de país (+52 o 52) que el cliente
// suele escribir o que pega el autocompletado.
export const normalizePhone = (v: string) => v.replace(/[\s\-().]/g, "").replace(/^\+?52(?=\d{10}$)/, "");
