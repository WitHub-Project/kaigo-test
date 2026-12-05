/** アプリ全体で1つだけ持つもの */
import { DataStore } from '../db/store';

export const store = new DataStore();

export const newId = (): string => crypto.randomUUID();
