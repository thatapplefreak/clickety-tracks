import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import {
  expandCatalogSet,
  listCatalogSets,
  parseCollectionPaste,
} from '../src/catalog/api';
import { matchCatalogQuery, normalizeQuery } from '../src/catalog/match';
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
    expect(() => parseCollectionPaste('curve,'.repeat(201))).toThrow(
      'That pasted list has too many lines: it can have up to 200 lines.',
    );
    expect(() => parseCollectionPaste('x'.repeat(20_001))).toThrow(
      'That pasted list is too long: it can be up to 20,000 characters.',
    );
    const curves = expandCatalogSet('brio.33773', 2).find(
      (row) => row.typeId === 'curve_large',
    );
    expect(curves?.quantity).toBe(24);
    for (const copies of [0, 1.5]) {
      expect(() => expandCatalogSet('brio.33773', copies)).toThrow(
        'Set copies must be a whole number of 1 or more.',
      );
    }
  });

  it('does not take one ordinary word for a boxed set', () => {
    for (const text of ['4 curve', '2 straight', 'switch', 'bridge', 'track']) {
      const { matched } = parseCollectionPaste(text);
      expect(matched.filter((row) => row.setId)).toEqual([]);
    }
  });

  it('maps every set to known pieces and links its source', () => {
    const sets = listCatalogSets();
    expect(sets.length).toBeGreaterThanOrEqual(60);
    for (const set of sets) {
      expect(set.wikiUrl, set.id).toMatch(/^https:\/\//);
      for (const piece of expandCatalogSet(set.id)) {
        expect(getPieceType(piece.typeId).id).toBe(piece.typeId);
        expect(piece.quantity).toBeGreaterThan(0);
      }
    }
  });

  it('finds each set by its maker and item number', () => {
    const productNumbers = listCatalogProducts().map((product) => product.itemNumber);
    for (const set of listCatalogSets()) {
      // These numbers also name single products, so the lookup may not pick the set.
      if (productNumbers.some((number) => set.itemNumber.includes(number))) continue;
      for (const query of [`${set.maker} ${set.itemNumber}`, set.itemNumber]) {
        const { matched } = parseCollectionPaste(query);
        expect(matched[0]?.setId, query).toBe(set.id);
      }
    }
  });

  it("does not use another set's item number as an alias", () => {
    const sets = listCatalogSets();
    for (const set of sets) {
      const aliases = (set.aliases ?? []).map(normalizeQuery);
      for (const other of sets) {
        if (other.id === set.id) continue;
        expect(aliases, `${set.id} / ${other.id}`).not.toContain(
          normalizeQuery(other.itemNumber),
        );
      }
    }
  });

  it('leaves a set name shared by two makers unmatched until the maker is given', () => {
    for (const name of ['Classic Figure 8 Set', 'Classic Figure-8 Set']) {
      const { matched, unmatched } = parseCollectionPaste(name);
      expect(matched).toEqual([]);
      expect(unmatched).toHaveLength(1);
      expect(parseCollectionPaste(name, 'BRIO').matched[0]?.setId).toBe('brio.33028');
      expect(parseCollectionPaste(name, 'Thomas').matched[0]?.setId).toBe(
        'thomas.lc09802',
      );
      expect(parseCollectionPaste(`BRIO ${name}`).matched[0]?.setId).toBe('brio.33028');
    }
  });

  it('marks sets whose source leaves a size or switch hand open', () => {
    const sets = new Map(listCatalogSets().map((set) => [set.id, set]));
    for (const id of [
      'hape.e3777',
      'thomas.lc99101',
      'thomas.lc99402',
      'thomas.lc99511',
    ]) {
      expect(sets.get(id)?.unconfirmed, id).toBe(true);
    }
  });

  it('requires a note on a set marked unconfirmed', () => {
    const set = {
      id: 'example.pack',
      maker: 'Example',
      name: 'Pack',
      itemNumber: 'EX-2',
      pieces: [{ typeId: 'straight_medium', quantity: 2 }],
      unconfirmed: true,
    };
    const check = (entry: object) =>
      validateProductFile({ version: 1, products: [], sets: [entry] });
    expect(check(set)).toEqual(['sets[0].notes must say what is unconfirmed']);
    expect(check({ ...set, notes: 'Sizes are not given.' })).toEqual([]);
    expect(check({ ...set, unconfirmed: 'yes' })).toHaveLength(1);
  });

  it('does not take a plain piece description for a boxed set', () => {
    for (const text of [
      'curved track',
      'straight track',
      '6 inch curved track',
      '3.5 inch curved track',
      '2 inch straight',
      'long curve',
      'long straight',
      'short curve',
      'switch track',
      'ascending track',
      'cross track',
      't switch',
      'curved switch',
      'suspension bridge',
    ]) {
      const { matched } = parseCollectionPaste(text);
      expect(
        matched.filter((row) => row.setId),
        text,
      ).toEqual([]);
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
