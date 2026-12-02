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
export { listStock } from './server/stock/service'
