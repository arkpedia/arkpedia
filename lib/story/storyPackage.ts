/** Account backups need the package identity and alias map without
 * importing artwork, route inventories or the Story asset resolver. */
export const STORY_REVISION = 'cd758bf6e2f24b61805c019f63c70f64c2940dc2';
export const LOCAL_STORY = process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1';
export const localReader = LOCAL_STORY || (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_STORY_READER === '1');
