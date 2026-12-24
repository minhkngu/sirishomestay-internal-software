// Cổng server action của module assets.
export {
  createAssetAction,
  createExistingAssetsAction,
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
  getAssetModelUsageAction,
} from './server/models/actions'
export { createStockAction, stockMoveAction, updateStockAction, deleteStockAction } from './server/stock/actions'
