/** One current draft per maker per edition, plus a shared shelf of named copies. */
export const TIER_LIST_KEY = 'arkpedia:tier-list:v1';
export const TIER_LIST_EVENT = 'arkpediaTierListChanged';
export const CHART_KEY = 'arkpedia:chart-maker:v1';
export const CHART_EVENT = 'arkpediaChartMakerChanged';

export const ENDFIELD_TIER_KEY = `${TIER_LIST_KEY}:endfield`;
export const ENDFIELD_TIER_EVENT = `${TIER_LIST_EVENT}:endfield`;
export const ENDFIELD_CHART_KEY = `${CHART_KEY}:endfield`;
export const ENDFIELD_CHART_EVENT = `${CHART_EVENT}:endfield`;

export const BOARD_LIBRARY_KEY = 'arkpedia:boards:v1';
export const BOARD_LIBRARY_EVENT = 'arkpediaBoardLibraryChanged';
/** Only manual library edits request a prompt save. Restoring a backup must not fire this. */
export const BOARD_SAVE_EVENT = 'arkpediaBoardSaveRequested';
