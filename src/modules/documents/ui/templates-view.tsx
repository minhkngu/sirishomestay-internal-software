'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { InvoiceTemplatesManager } from './invoice-templates-manager'
import { TemplatesManager } from './templates-manager'

type InvoiceTemplate = {
  id: string
  name: string
  isDefault: boolean
  isSystem: boolean
  hasBody: boolean
  kind: 'standard' | 'termination' | 'room_change'
  style: 'formal' | 'modern'
  body: string | null
  preview: string | null
}
type WordTemplate = {
  id: string
  docType: string
  name: string
  hasFile: boolean
  hasBody: boolean
  isDefault: boolean
  style: 'formal' | 'modern'
  body: string | null
  preview: string | null
}

const TABS = [
  { id: 'invoice', label: 'Mẫu hóa đơn' },
  { id: 'word', label: 'Hợp đồng và biên bản' },
] as const

export function TemplatesView({
  invoiceTemplates,
  wordTemplates,
  canEdit = true,
}: {
  invoiceTemplates: InvoiceTemplate[]
  wordTemplates: WordTemplate[]
  canEdit?: boolean
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('invoice')
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Mẫu giấy tờ</h1>
        <p className="mt-1 text-[13px] text-muted-foreground max-md:hidden">
          Quản lý mẫu hóa đơn PDF và mẫu hợp đồng, phụ lục, biên bản soạn trong app.
        </p>
      </div>

      <div className="flex gap-6 border-b border-border/70" role="tablist" aria-label="Mẫu giấy tờ">
        {TABS.map((t) => {
          const active = tab === t.id
          const count = t.id === 'invoice' ? invoiceTemplates.length : wordTemplates.length
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                '-mb-px flex items-baseline gap-1.5 border-b-2 px-0.5 pb-2 text-[13px] transition-colors',
                active
                  ? 'border-primary font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
            </button>
          )
        })}
      </div>

      {tab === 'invoice' ? (
        <InvoiceTemplatesManager templates={invoiceTemplates} canEdit={canEdit} />
      ) : (
        <TemplatesManager templates={wordTemplates} canEdit={canEdit} />
      )}
    </div>
  )
}
