import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import {
  expandCatalogSet,
  listCatalogSets,
  parseCollectionPaste,
} from '../src/catalog/api';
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

  it('loads boxed sets and expands them into generic counts', () => {
    expect(listCatalogSets().length).toBeGreaterThanOrEqual(6);
    const starter = expandCatalogSet('brio.33773');
    expect(starter.find((piece) => piece.typeId === 'curve_large')?.quantity).toBe(12);
    expect(expandCatalogSet('ikea.lillabo.00320054', 2)[0]?.quantity).toBe(24);
  });

  it('parses a pasted inventory and returns unmatched lines', () => {
    const parsed = parseCollectionPaste(
      '4x large curve, 2 brio switch\nmystery plank\nBRIO 33773',
    );
    expect(
      parsed.matched.some((row) => row.typeId === 'curve_large' && row.quantity === 4),
    ).toBe(true);
    expect(parsed.matched.some((row) => row.setId === 'brio.33773')).toBe(true);
    expect(parsed.unmatched.map((row) => row.line)).toContain('mystery plank');
  });

  it('reads the same quantities as the collection dialog', () => {
    const read = (text: string) => {
      const row = parseCollectionPaste(text).matched[0];
      return [row?.quantity, row?.typeId ?? row?.setId];
    };
    expect(read('8 inch straight')).toEqual([1, 'straight_8in']);
    expect(read('2 8 inch straight')).toEqual([2, 'straight_8in']);
    expect(read('3 x 8 inch straight')).toEqual([3, 'straight_8in']);
    expect(read('12 long straight')).toEqual([12, 'straight_long']);
    expect(read('BRIO 33342 x8')).toEqual([8, 'curve_large']);
    expect(read('33342x8')).toEqual([8, 'curve_large']);
    expect(read('2 33773')).toEqual([2, 'brio.33773']);
    expect(read('10 piece track set')).toEqual([1, 'ikea.lillabo.30363725']);
  });

  // The examples in src/catalog/UI.md.
  it('reads the documented paste examples', () => {
    const { matched, unmatched } = parseCollectionPaste(
      [
        '# spares, 9 long straight',
        'large curve, - 12 long straight, 4x large curve, 2 x 33341',
        'Railway Starter Set A, 2 x 33773',
        '2 brio switch, 4 curve, 4x33341',
      ].join('\n'),
    );
    expect(
      matched.map((row) => [row.quantity, row.query, row.setId ?? row.typeId]),
    ).toEqual([
      [1, 'large curve', 'curve_large'],
      [12, 'long straight', 'straight_long'],
      [4, 'large curve', 'curve_large'],
      [2, '33341', 'straight_long'],
      [1, 'Railway Starter Set A', 'brio.33773'],
      [2, '33773', 'brio.33773'],
    ]);
    expect(unmatched.map((row) => row.line)).toEqual([
      '2 brio switch',
      '4 curve',
      '4x33341',
    ]);
    expect(unmatched[0]!.candidates.length).toBeGreaterThan(1);
    expect(() => parseCollectionPaste('curve,'.repeat(201))).toThrow('200 lines');
    expect(() => parseCollectionPaste('x'.repeat(20_001))).toThrow('20000 characters');
    const curves = expandCatalogSet('brio.33773', 2).find(
      (row) => row.typeId === 'curve_large',
    );
    expect(curves?.quantity).toBe(24);
  });

  it('does not take one ordinary word for a boxed set', () => {
    for (const text of ['4 curve', '2 straight', 'switch', 'bridge', 'track']) {
      const { matched } = parseCollectionPaste(text);
      expect(matched.filter((row) => row.setId)).toEqual([]);
    }
  });

  it('keeps the switch hand when one item number covers both', () => {
    const pieces = expandCatalogSet('brio.33394');
    const right = pieces.find((piece) => piece.typeId === 'switch_right_short');
    expect(right).toMatchObject({ quantity: 1 });
    expect(right?.productId).toBeUndefined();
  });

  it('allows a product row with no wiki link', () => {
    expect(
      validateProductFile({
        version: 1,
        products: [
          {
            id: 'example.plain',
            maker: 'Example',
            name: 'Plain straight',
            itemNumber: 'EX-1',
            typeId: 'straight_medium',
          },
        ],
      }),
    ).toEqual([]);
  });
});
