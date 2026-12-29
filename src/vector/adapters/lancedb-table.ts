/**
 * How a LanceDB table is made: how long its vectors are, and how many bytes a number takes. LanceDB fits what it is given to the table that is there, and
 * says nothing: a longer vector is cut, a shorter one gets empty places. So a table that is filled anew takes the length of what comes.
 */
import type { LanceRow } from './lancedb-rows.ts';

/**
 * Two bytes a number instead of four, for tables that are made from now on: a third less on disk, and the nearest notes stay the nearest. Asked for by
 * somebody's own arra. A table of before is read and written as it is, whichever it has.
 */
export const HALF_FLOATS = { ARRA_VECTOR_FLOATS: 'half' } as const;
const wantsHalf = (): boolean => process.env.ARRA_VECTOR_FLOATS === HALF_FLOATS.ARRA_VECTOR_FLOATS;

async function schemaOf(length: number, half: boolean) {
  const { Field, FixedSizeList, Float16, Float32, Schema, Utf8 } = await import('apache-arrow');
  const texts = ['id', 'text', 'metadata'].map((name) => new Field(name, new Utf8(), true));
  return new Schema([...texts, new Field('vector', new FixedSizeList(length, new Field('item', half ? new Float16() : new Float32(), true)), true)]);
}

export async function makeTable(db: any, name: string, length: number): Promise<any> {
  return db.createEmptyTable(name, await schemaOf(length, wantsHalf()));
}

/**
 * The nearest half float. It is done here, for apache-arrow 18 loses the carry: 0.12499 becomes 0.0625 and not 0.125, which befell a number in every fifth
 * vector. What is a half float already it leaves as it is. 11 bits of a number stay when it is made so large that the others fall off, and small again.
 */
export function halfFloat(x: number): number {
  if (Math.abs(x) < 2 ** -14) return x + 1.5 * 2 ** 28 - 1.5 * 2 ** 28; // so small a one has fewer bits: steps of 2^-24
  const large = x * (2 ** 42 + 1);
  return large - (large - x);
}
const typeOf = async (table: any) => (await table.schema()).fields.find((field: any) => field.name === 'vector').type;
const isHalf = (type: any): boolean => String(type.children[0].type) === 'Float16';
const inHalves = (rows: LanceRow[]): LanceRow[] => rows.map((row) => ({ ...row, vector: row.vector.map(halfFloat) }));

/** The rows as this table can take them. */
export const fitting = async (table: any, rows: LanceRow[]): Promise<LanceRow[]> => (isHalf(await typeOf(table)) ? inHalves(rows) : rows);

/** These rows and no others, in vectors as long as theirs. */
export async function fillAnew(table: any, given: LanceRow[]): Promise<void> {
  const type = await typeOf(table), half = isHalf(type), rows = half ? inHalves(given) : given, length = rows[0]!.vector.length;
  if (type.listSize === length) return table.add(rows, { mode: 'overwrite' });
  const { makeArrowTable } = await import('@lancedb/lancedb');
  await table.add(makeArrowTable(rows as unknown as Record<string, unknown>[], { schema: await schemaOf(length, half) }), { mode: 'overwrite' });
}
