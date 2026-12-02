// Cổng phía server của module assets: chỉ những gì nơi ngoài module đang dùng.
export {
  listAssets,
  listPurchasedAssetIds,
  getAssetPurchaseInfo,
  getAsset,
  assetHistory,
  assetLocationLabel,
  listContractAssetOptions,
  createAsset,
  updateAsset,
  createAssetInTransaction,
  moveAssetsInTransaction,
  setAssetStatusInTransaction,
  deleteAsset,
  deleteAssetInTransaction,
} from './server/assets/service'
export {
  listAssetCategories,
  createAssetCategory,
  updateAssetCategory,
  deleteAssetCategory,
  type AssetCategory,
} from './server/categories/service'
export {
  listAssetModels,
  createAssetModel,
  updateAssetModel,
  deleteAssetModel,
  type AssetModel,
  type AssetModelRow,
} from './server/models/service'
export { listStock } from './server/stock/service'
