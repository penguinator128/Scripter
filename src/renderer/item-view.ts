import type { ItemFilter, ItemOrder } from '../shared/script/tags';

/** How the Elements panel is showing things. */
export interface ItemView extends ItemFilter {
  isPacking: boolean;
  order: ItemOrder;
  /** The scenes to pack for, or null for all of them. */
  packFor: string[] | null;
  /** The category the last thing went in, ready for the next one. */
  addTo: string;
}

/** Shows everything there is. */
export const noFilter: ItemFilter = { words: '', category: '', status: '', scene: '' };

export const startingItemView: ItemView = { ...noFilter, isPacking: false, order: 'category', packFor: null, addTo: 'props' };
