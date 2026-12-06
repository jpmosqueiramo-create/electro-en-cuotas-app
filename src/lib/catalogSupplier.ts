export interface CatalogSupplier { name: string; address: string; taxId: string; revision: number }

export function supplierKey(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-AR');
}

export function supplierTaxId(value: string) {
  const digits = value.trim().replace(/-/g, '');
  if (!/^\d{11}$/.test(digits)) return null;
  const weights = [5,4,3,2,7,6,5,4,3,2];
  const sum = weights.reduce((total, weight, i) => total + weight * Number(digits[i]), 0);
  const check = (11 - sum % 11) % 11;
  return check === Number(digits[10]) ? digits : null;
}
