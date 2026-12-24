// Cổng phía server của module assets: chỉ những gì nơi ngoài module đang dùng.
export {
  listAssets,
  listAssetsByPurchase,
  listPurchasedAssetIds,
  getAssetPurchaseInfo,
  getAsset,
  getAssetReplacementHistory,
  assetHistory,
  assetLocationLabel,
  listContractAssetOptions,
  createAsset,
  updateAsset,
  createAssetInTransaction,
  createAssetsBatchInTransaction,
  moveAssetsInTransaction,
  replaceAsset,
  setAssetStatusInTransaction,
  deleteAsset,
  deleteAssetInTransaction,
  type Asset,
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
  getAssetModelUsage,
  type AssetModel,
  type AssetModelRow,
} from './server/models/service'
export {
  listStock,
  receiveStockFromPurchaseInTransaction,
  revertStockFromPurchaseInTransaction,
} from './server/stock/service'
