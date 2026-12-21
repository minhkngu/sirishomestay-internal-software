import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { listAssetCategories, listAssetModels } from '@/modules/assets'
import { ModelList } from '@/modules/assets/ui'
import { RequirePermission, getAccessContext } from '@/modules/platform'

export default async function CatalogPage() {
  return (
    <RequirePermission perm="catalog">
      <Catalog />
    </RequirePermission>
  )
}

async function Catalog() {
  const ctx = await getAccessContext()
  const [categories, models] = await Promise.all([
    listAssetCategories(db, ctx, { includeInactive: true }),
    listAssetModels(db, ctx, { includeInactive: true }),
  ])

  return (
    <div className="space-y-4">
      <PageHeader title="Danh mục sản phẩm" />
      <p className="-mt-2 text-sm text-muted-foreground max-md:hidden">
        Nơi định nghĩa duy nhất các sản phẩm (tài sản từng chiếc và vật tư theo số lượng) để chọn khi mua hàng hoặc nhập
        đồ có sẵn.
      </p>
      <ModelList
        categories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          group: c.group,
          codePrefix: c.codePrefix,
          sortOrder: c.sortOrder,
          isActive: c.isActive,
        }))}
        models={models.map((m) => ({
          id: m.id,
          categoryId: m.categoryId,
          categoryName: m.categoryName,
          group: m.group,
          codePrefix: m.codePrefix,
          name: m.name,
          brand: m.brand,
          model: m.model,
          unit: m.unit,
          defaultPrice: m.defaultPrice,
          note: m.note,
          isActive: m.isActive,
        }))}
      />
    </div>
  )
}
