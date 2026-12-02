// Cổng server action của module assets.
export {
  createAssetAction,
  updateAssetAction,
  moveAssetsAction,
  replaceAssetAction,
  setAssetStatusAction,
  deleteAssetAction,
} from './server/assets/actions'
export {
  createAssetCategoryAction,
  updateAssetCategoryAction,
  deleteAssetCategoryAction,
} from './server/categories/actions'
export {
  createAssetModelAction,
  updateAssetModelAction,
  deleteAssetModelAction,
} from './server/models/actions'
export {
  createStockItemAction,
  updateStockItemAction,
  deleteStockItemAction,
  adjustStockAction,
  moveStockAction,
} from './server/stock/actions'
