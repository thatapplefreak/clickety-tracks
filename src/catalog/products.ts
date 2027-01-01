import { buildPieceTypes } from './build';
import raw from './products.json';
import type { CatalogProduct } from './types';

const TYPE_IDS = new Set(buildPieceTypes().map((piece) => piece.id));

export interface ProductFile {
  version: 1;
  products: CatalogProduct[];
}

export function loadProductFile(data: unknown = raw): ProductFile {
  const errors = validateProductFile(data);
  if (errors.length > 0) {
    throw new Error(`Product catalog is invalid: ${errors[0]}`);
  }
  return data as ProductFile;
}

export function listCatalogProducts(): CatalogProduct[] {
  return loadProductFile().products;
}

export function getCatalogProduct(id: string): CatalogProduct | undefined {
  return listCatalogProducts().find((product) => product.id === id);
}

const IMAGE_HINT = /\.(png|jpe?g|gif|webp|svg)(\?|$)/i;

export function validateProductFile(data: unknown): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== 'object') {
    return ['Product file must be an object'];
  }
  const file = data as Record<string, unknown>;
  if (file.version !== 1) errors.push('Product file version must be 1');
  if (!Array.isArray(file.products)) {
    errors.push('Product file needs a products array');
    return errors;
  }
  if (file.products.length > 2000) {
    errors.push('Product file exceeds 2000 entries');
  }
  const ids = new Set<string>();
  for (const [index, entry] of file.products.entries()) {
    const prefix = `products[${index}]`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${prefix} must be an object`);
      continue;
    }
    const product = entry as Record<string, unknown>;
    for (const key of ['id', 'maker', 'name', 'itemNumber', 'typeId', 'wikiUrl']) {
      if (typeof product[key] !== 'string' || product[key].trim() === '') {
        errors.push(`${prefix}.${key} must be a non-empty string`);
      }
    }
    if (typeof product.id === 'string') {
      if (ids.has(product.id)) errors.push(`Duplicate product id ${product.id}`);
      ids.add(product.id);
    }
    if (typeof product.typeId === 'string' && !TYPE_IDS.has(product.typeId)) {
      errors.push(`${prefix} maps to unknown type ${product.typeId}`);
    }
    if (typeof product.wikiUrl === 'string') {
      if (!/^https:\/\//.test(product.wikiUrl)) {
        errors.push(`${prefix}.wikiUrl must be an https URL`);
      }
      if (IMAGE_HINT.test(product.wikiUrl)) {
        errors.push(`${prefix}.wikiUrl must link to a page, not an image`);
      }
    }
    if (product.aliases !== undefined) {
      if (
        !Array.isArray(product.aliases) ||
        product.aliases.some((alias) => typeof alias !== 'string')
      ) {
        errors.push(`${prefix}.aliases must be strings`);
      }
    }
    if (product.measured !== undefined) {
      if (!product.measured || typeof product.measured !== 'object') {
        errors.push(`${prefix}.measured must be an object`);
      }
    }
    for (const banned of ['image', 'logo', 'photo', 'thumbnail']) {
      if (banned in product) {
        errors.push(`${prefix} must not include ${banned}`);
      }
    }
  }
  return errors;
}
