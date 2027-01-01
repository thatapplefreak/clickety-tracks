import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import { matchCatalogQuery } from '../src/catalog/match';
import { listCatalogProducts, validateProductFile } from '../src/catalog/products';
import { validateCatalog } from '../src/catalog/validate';
import raw from '../src/catalog/products.json';

describe('catalog', () => {
  it('includes the expanded 40 mm family and keeps original ids', () => {
    const ids = listPieceTypes().map((piece) => piece.id);
    for (const id of [
      'straight_long',
      'straight_medium',
      'straight_short',
      'straight_mini',
      'curve_large',
      'curve_small',
      'switch_left',
      'switch_right',
      'switch_y',
      'crossing',
      'crossing_116',
      'adapter_male_male',
      'adapter_female_female',
      'ramp_ascending',
      'buffer_stop',
      'straight_half',
      'straight_5_75in',
      'straight_2in',
      'bridge_suspension',
      'riser_64',
      'turntable_4way',
      'station_track',
      'engine_shed_track',
      'adapter_lionel_2in',
      'switch_t_left',
      'switch_t_right',
      'crossing_curved',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('validates piece geometry and the product file', () => {
    expect(validateCatalog()).toEqual([]);
    expect(validateProductFile(raw)).toEqual([]);
    expect(listCatalogProducts().length).toBeGreaterThan(20);
  });

  it('rejects product rows that embed images or unknown types', () => {
    const errors = validateProductFile({
      version: 1,
      products: [
        {
          id: 'bad',
          maker: 'Example',
          name: 'Nope',
          itemNumber: '1',
          typeId: 'missing_type',
          wikiUrl: 'https://example.com/logo.png',
          image: 'nope',
        },
      ],
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('fuzzy-matches messy collection names', () => {
    expect(matchCatalogQuery('BRIO 33342').productId).toBe('brio.33342');
    expect(matchCatalogQuery('5 3/4 straight').typeId).toBe('straight_5_75in');
    expect(matchCatalogQuery('Lionel 2 inch adapter').typeId).toBe('adapter_lionel_2in');
    expect(matchCatalogQuery('Maple Landmark 4 inch').productId).toBe('maple.10504');
    expect(matchCatalogQuery('Maple Landmark 8 inch').productId).toBe('maple.10508');
    expect(matchCatalogQuery('BRIO T-switch 33463').productId).toBe('brio.33463');
    expect(matchCatalogQuery('Thomas track adapters LC99214').productId).toBe(
      'thomas.lc99214',
    );
    expect(matchCatalogQuery('Fisher-Price BCG12').productId).toBe('thomas.fisher.bcg12');
    const miss = matchCatalogQuery('purple helicopter pad');
    expect(miss.matched).toBe(false);
  });

  it('keeps T-switch and curved-crossing connectors distinct', () => {
    const tee = getPieceType('switch_t_left');
    expect(tee.connectors.find((item) => item.id === 'diverge')?.heading).toBeCloseTo(
      Math.PI / 2,
    );
    const crossing = getPieceType('crossing_curved');
    const a = crossing.connectors.find((item) => item.id === 'a')!;
    const c = crossing.connectors.find((item) => item.id === 'c')!;
    expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeGreaterThan(20);
  });
});
