import type { Module } from '../core/runtime.ts';
import { saveBook, saveBundle, saveProduct, setPrice, workOutPrice } from './actions.ts';

export const catalog: Module = { id: 'catalog', actions: [saveProduct, saveBundle, saveBook, setPrice], questions: [workOutPrice] };
