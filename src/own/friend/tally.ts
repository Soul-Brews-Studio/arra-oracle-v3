/** The numbers of a measurement, each counted from what was asked and shown. How they are said stands in report.ts. */
import type { Asked, Round } from './asking.ts';
import { isRight, isSure, onTheScreen, sureAndWrong, verdictOf, wasTold } from './count.ts';
import { LIVES, notesOf, type Kind, type Mark } from './lives.ts';

/** How many, and of how many. */
export type Share = readonly [some: number, all: number];
const share = (all: Asked[], fits: (one: Asked) => boolean): Share => [all.filter(fits).length, all.length];

export interface Tally {
  right: Share;
  /** Of the answers that sounded sure. */
  sureAndWrong: Share;
  /** Of what was told: right, and how many of these came after "I am not sure". */
  told: Share;
  toldUnsure: number;
  kinds: Record<Exclude<Kind, 'none'>, Share>;
  /** Asked about a note that holds more than one thing. */
  longNotes: Share;
  /** The right note was said first, with lines of it that do not answer. Not right. */
  wrongLines: number;
  /** Of what nobody told, by how I answered. */
  never: Record<Asked['level'], number>;
  /** The right note stood on the screen, first or below. */
  onTheScreen: Share;
  /** What was told with `remember`: right at once, after closing and opening, after `arra again`. Null: that was not measured for every life. */
  atOnce: Share;
  dayAfter: Share;
  afterAgain: Share | null;
  /** In the lives whose questions whoever sets a limit does not read, and of the answers there that sounded sure (lives.ts). */
  kept: Share;
  keptSureAndWrong: Share;
  unseen: Share;
  unseenSureAndWrong: Share;
  /** Notes of somebody else that were given as an answer. */
  strangers: number;
  /** Questions the embedder did not answer in time for. */
  away: number;
}

/** Letters. */
const LONG = 400;
const nameOf = ({ life, question }: Asked) => `${life} ${question.id}`;

export function tallyOf(rounds: Round[]): Tally {
  const asked = rounds.flatMap((round) => round.dayAfter), told = asked.filter(wasTold), never = asked.filter((one) => !wasTold(one));
  const atOnce = rounds.flatMap((round) => round.atOnce), remembered = new Set(atOnce.map(nameOf));
  const afterAgain = rounds.flatMap((round) => round.afterAgain ?? []), all = [...asked, ...atOnce, ...afterAgain];
  const marked = (mark: Mark) => asked.filter((one) => LIVES[one.life] === mark), kept = marked('kept'), unseen = marked('unseen');
  const long = new Set(rounds.flatMap(({ life }) => notesOf(life).filter((note) => note.text.length > LONG).map((note) => `${life} ${note.id}`)));
  const ofKind = (kind: Kind) => share(told.filter((one) => one.question.kind === kind), isRight);
  const saying = (level: Asked['level']) => never.filter((one) => one.level === level).length;
  return {
    right: share(asked, isRight),
    sureAndWrong: share(asked.filter(isSure), sureAndWrong),
    told: share(told, isRight),
    toldUnsure: told.filter((one) => isRight(one) && !isSure(one)).length,
    kinds: { plain: ofKind('plain'), otherwords: ofKind('otherwords'), otherlang: ofKind('otherlang'), changed: ofKind('changed') },
    longNotes: share(told.filter((one) => long.has(`${one.life} ${one.question.answer}`)), isRight),
    wrongLines: told.filter((one) => verdictOf(one) === 'other words').length,
    never: { nothing: saying('nothing'), unsure: saying('unsure'), sure: saying('sure') },
    onTheScreen: share(told, onTheScreen),
    atOnce: share(atOnce, isRight),
    dayAfter: share(asked.filter((one) => remembered.has(nameOf(one))), isRight),
    afterAgain: rounds.every((round) => round.afterAgain) ? share(afterAgain, isRight) : null,
    kept: share(kept, isRight),
    keptSureAndWrong: share(kept.filter(isSure), sureAndWrong),
    unseen: share(unseen, isRight),
    unseenSureAndWrong: share(unseen.filter(isSure), sureAndWrong),
    strangers: all.filter((one) => verdictOf(one) === 'a stranger').length,
    away: all.filter((one) => one.by === 'away').length,
  };
}
