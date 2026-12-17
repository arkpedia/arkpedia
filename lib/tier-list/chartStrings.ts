/**
 * Every string the chart maker shows that the Tier List maker does not already have
 * (lib/tier-list/strings.ts), on the site's text layer (feature `chart-maker`). The maker reads
 * them through `useChartStrings()` (./useMakerStrings.ts); `CHART_STRINGS` is the same object
 * in English.
 */
import chartRoute from '@/pages/polls/chart-maker.route.json';
import { defineText, type TextParams } from '@/lib/i18n/siteText';
import { englishText } from './strings';
import type { AxisEnd, AxisLine } from './chart';

/** The maker's name is its menu label (the page catalogue's, translated with the menu). */
export const CHART_NAME = chartRoute.nav[0].label;
export const CHART_PATH = '/polls/chart-maker';

export const CHART_TEXT = defineText('chart-maker', 'Chart maker', {
  eyebrow: 'Rhodes Island // Community',
  sub: 'Place operators on a labelled grid, a bingo board, or anywhere between two axes.',
  description: 'Make an Arknights chart, a bingo board, or a chart with two axes of your own.',
  // The same page in Arkpedia Endfield (pages/endfield/chart-maker.tsx). Its sub line names no game.
  'endfield.description': 'Make an Arknights: Endfield chart, a bingo board, or a chart with two axes of your own.',

  boardHeading: 'Your chart',
  titleLabel: 'Chart name',
  titlePlaceholder: 'Name your chart',
  version: 'Chart version',
  'kinds.grid': 'Grid',
  'kinds.bingo': 'Bingo',
  'kinds.axes': 'Axes',
  bingoTitle: 'Bingo title',
  bingoBoard: 'Bingo board',
  bingoSize: 'Bingo board size',
  bingoResizeConfirm: 'Shrinking the board will remove prompts, artwork, colours, or marks outside the new grid. Resize anyway?',
  bingoFree: 'Free space',
  bingoFreeOdd: 'Free space (odd sizes)',
  bingoShuffle: 'Shuffle squares',
  bingoMode: 'Bingo mode',
  bingoMarkColor: 'Mark colour',
  'bingoModes.edit': 'Edit',
  'bingoModes.play': 'Play',
  bingoSquareContent: 'Row {row}, column {column}: {content}',
  bingoSquare: 'Row {row}, column {column}',
  addColumn: 'Add a column',
  addRow: 'Add a row',
  removeColumn: 'Remove column {n}',
  removeRow: 'Remove row {n}',
  showGridHeaders: 'Show row and column labels',
  showCellLabels: 'Show cell labels',
  gridLabels: 'Grid labels',
  columnLabel: 'Column {n} label',
  rowLabel: 'Row {n} label',
  columnPlaceholder: 'Column {n}',
  rowPlaceholder: 'Row {n}',
  gridFull: 'A grid has at most {max} each way.',
  cellLabel: 'Label of row {row}, column {column}',
  cellItemsLabelled: 'Items in {label}',
  cellItems: 'Items in row {row}, column {column}',
  cellPlaceholder: 'Label',
  cellColor: 'Colour of row {row}, column {column}',
  cellColorReset: 'Back to its own colour',
  'axisLabel.top': 'Top of the vertical axis',
  'axisLabel.bottom': 'Bottom of the vertical axis',
  'axisLabel.left': 'Left of the horizontal axis',
  'axisLabel.right': 'Right of the horizontal axis',
  'axisPlaceholder.top': 'Top',
  'axisPlaceholder.bottom': 'Bottom',
  'axisPlaceholder.left': 'Left',
  'axisPlaceholder.right': 'Right',
  axisLines: 'Axes shown',
  'axisLine.horizontal': 'Horizontal axis',
  'axisLine.vertical': 'Vertical axis',
  plane: 'The chart: drop items anywhere on it',
  hint: 'Drag items onto the chart. Drop one anywhere else to put it back.',
  empty: 'Empty the chart',
  emptyNothing: 'Nothing is on the chart yet.',
  startOver: 'Start over',
  startOverConfirm: 'Start over? This clears all chart layouts and their labels.',
  saved: 'Saved in this browser.',
  notSaved: 'Not saved: a shared chart.',

  share: 'Share',
  shareDialog: 'Share this chart',
  'shareModes.full.title': 'Full chart',
  'shareModes.full.body': 'Everything as it stands: the labels, what is placed and the chosen filters.',
  'shareModes.template.title': 'Template',
  'shareModes.template.body': 'The labels and the chosen filters with nothing placed, for others to fill in.',
  'shareModes.quiz.title': 'Quiz',
  'shareModes.quiz.body': 'Your grid, empty, and only the items you placed. Others sort them and are scored against your chart.',
  quizGridOnly: 'A quiz is made from the grid version.',
  'sharedNotice.full': 'You are looking at a shared chart. Changes here are not saved, and your own chart is untouched.',
  'sharedNotice.template': 'You are looking at a shared chart template. Changes here are not saved, and your own chart is untouched.',
  'sharedNotice.quiz': 'Quiz: drag every item into the cell you think its maker chose, then check your answers. Your own chart is untouched.',
  quizDetail: '{correct} of {total} in the right cell',
  quizRight: 'right cell',
  quizWrong: 'wrong cell',
  sharedBroken: 'That link does not hold a chart. Showing your own.',
  keepSharedConfirm: 'Replace your own saved chart with this one?',

  // A sample's card on the polls page: the maker's name and which version the sample is.
  sampleHeading: '{name} · {kind}',
  imageDialog: 'Chart image',
  // The image's description, cell by cell: what a cell holds, and whether a bingo square is marked.
  imageCell: '{label}: {items}',
  imageCellMarked: '{label}: {items}, marked',
  imageFreeMarked: 'Free space, marked',
  imageAltTitled: 'Chart image: {title}',
  imageAlt: 'Chart image',
});

type Say = (key: keyof typeof CHART_TEXT.messages, params?: TextParams) => string;
const ENDS = ['top', 'bottom', 'left', 'right'] as const satisfies readonly AxisEnd[];

/** The maker's words, worded by `text`, under the name the menu gives it. */
export function chartStrings(text: Say, name: string) {
  const ends = (prefix: 'axisLabel' | 'axisPlaceholder') => Object.fromEntries(ENDS.map(end => [end, text(`${prefix}.${end}`)])) as Record<AxisEnd, string>;
  const mode = (id: 'full' | 'template' | 'quiz') => ({ title: text(`shareModes.${id}.title`), body: text(`shareModes.${id}.body`) });
  return {
    title: name,
    navLabel: name,
    eyebrow: text('eyebrow'),
    sub: text('sub'),
    description: text('description'),
    endfield: { description: text('endfield.description') },

    boardHeading: text('boardHeading'),
    titleLabel: text('titleLabel'),
    titlePlaceholder: text('titlePlaceholder'),
    version: text('version'),
    kinds: { grid: text('kinds.grid'), bingo: text('kinds.bingo'), axes: text('kinds.axes') },
    bingoTitle: text('bingoTitle'),
    bingoBoard: text('bingoBoard'),
    bingoSize: text('bingoSize'),
    bingoDimensions: (size: number) => `${size}×${size}`,
    bingoResizeConfirm: text('bingoResizeConfirm'),
    bingoFree: text('bingoFree'),
    bingoFreeOdd: text('bingoFreeOdd'),
    bingoShuffle: text('bingoShuffle'),
    bingoMode: text('bingoMode'),
    bingoMarkColor: text('bingoMarkColor'),
    bingoModes: { edit: text('bingoModes.edit'), play: text('bingoModes.play') },
    bingoSquare: (row: number, column: number, content: string) => (content ? text('bingoSquareContent', { row, column, content }) : text('bingoSquare', { row, column })),
    addColumn: text('addColumn'),
    addRow: text('addRow'),
    removeColumn: (n: number) => text('removeColumn', { n }),
    removeRow: (n: number) => text('removeRow', { n }),
    showGridHeaders: text('showGridHeaders'),
    showCellLabels: text('showCellLabels'),
    gridLabels: text('gridLabels'),
    columnLabel: (n: number) => text('columnLabel', { n }),
    rowLabel: (n: number) => text('rowLabel', { n }),
    columnPlaceholder: (n: number) => text('columnPlaceholder', { n }),
    rowPlaceholder: (n: number) => text('rowPlaceholder', { n }),
    gridFull: (max: number) => text('gridFull', { max }),
    cellLabel: (row: number, column: number) => text('cellLabel', { row, column }),
    cellItems: (label: string, row: number, column: number) => (label.trim() ? text('cellItemsLabelled', { label: label.trim() }) : text('cellItems', { row, column })),
    cellPlaceholder: text('cellPlaceholder'),
    cellColor: (row: number, column: number) => text('cellColor', { row, column }),
    cellColorReset: text('cellColorReset'),
    axisLabel: ends('axisLabel'),
    axisPlaceholder: ends('axisPlaceholder'),
    axisLines: text('axisLines'),
    axisLine: { horizontal: text('axisLine.horizontal'), vertical: text('axisLine.vertical') } satisfies Record<AxisLine, string>,
    plane: text('plane'),
    hint: text('hint'),
    empty: text('empty'),
    emptyNothing: text('emptyNothing'),
    startOver: text('startOver'),
    startOverConfirm: text('startOverConfirm'),
    saved: text('saved'),
    notSaved: text('notSaved'),

    share: text('share'),
    shareDialog: text('shareDialog'),
    shareModes: { full: mode('full'), template: mode('template'), quiz: mode('quiz') },
    quizGridOnly: text('quizGridOnly'),
    sharedNotice: { full: text('sharedNotice.full'), template: text('sharedNotice.template'), quiz: text('sharedNotice.quiz') },
    quizDetail: (correct: number, total: number) => text('quizDetail', { correct, total }),
    quizRight: text('quizRight'),
    quizWrong: text('quizWrong'),
    sharedBroken: text('sharedBroken'),
    keepSharedConfirm: text('keepSharedConfirm'),

    sampleHeading: (kind: 'grid' | 'bingo' | 'axes') => text('sampleHeading', { name, kind: text(`kinds.${kind}`) }),
    imageDialog: text('imageDialog'),
    imageCell: (label: string, items: string, marked: boolean) => text(marked ? 'imageCellMarked' : 'imageCell', { label, items }),
    imageFree: (marked: boolean) => (marked ? text('imageFreeMarked') : text('bingoFree')),
    imageFile: 'arkpedia-chart.png',
    imageAlt: (title: string) => (title.trim() ? text('imageAltTitled', { title: title.trim() }) : text('imageAlt')),
    imageSource: 'arkpedia.net/polls/chart-maker',
  };
}

export type ChartStrings = ReturnType<typeof chartStrings>;

/** The chart maker's words in English. A page reads `useChartStrings()` instead. */
export const CHART_STRINGS: ChartStrings = chartStrings(englishText(CHART_TEXT), CHART_NAME);
