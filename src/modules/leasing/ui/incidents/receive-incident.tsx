'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { ContactField, type ContactOption } from '@/modules/contacts/ui'
import type { IncidentStatus } from '@/domain/statuses'
import {
  acceptIncidentAction,
  getIncidentHandlerOptionsAction,
  setIncidentStatusAction,
} from '../../server/incidents/actions'
import { HandlerKindField, type HandlerKind } from './handler-kind-field'
import { HandlerSuggestions } from './handler-suggestions'

type HandlerOptions = {
  id: string
  title: string
  description: string
  assignees: { id: string; name: string }[]
  contactOptions: ContactOption[]
  currentUserId: string
}

/** Có người xử lý chưa: nhân viên được giao hoặc thợ, nhà cung cấp đã gắn. */
export const hasIncidentHandler = (i: { assigneeName: string | null; contacts: unknown[] }) =>
  !!i.assigneeName || i.contacts.length > 0

/**
 * Nhãn nút chuyển trạng thái: sự cố mới chưa có người xử lý thì "Giao xử lý" (mở hộp thoại chọn người),
 * đã có người thì "Bắt đầu xử lý" đổi trạng thái luôn. `busy` là lúc đang mở hộp thoại hoặc đang lưu.
 */
export function advanceLabel(status: string, hasHandler: boolean, busy = false): string {
  if (status === 'new') {
    if (busy) return hasHandler ? 'Đang lưu…' : 'Đang mở…'
    return hasHandler ? 'Bắt đầu xử lý' : 'Giao xử lý'
  }
  return busy ? 'Đang lưu…' : 'Hoàn tất'
}

/**
 * Chuyển trạng thái sự cố từ danh sách, bảng hoặc popup. Sự cố mới chưa có người xử lý thì mở popup "Giao xử lý"
 * chọn nhân viên hoặc bên ngoài trước; đã có người xử lý hoặc bước khác thì đổi trạng thái luôn.
 * `busyId` là sự cố đang được xử lý (đang mở popup hoặc đang lưu), để nút của đúng dòng đó báo đang làm.
 */
export function useAdvanceIncident(onDone: () => void) {
  const [pending, start] = useTransition()
  const [receiving, setReceiving] = useState<HandlerOptions | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  function advance(id: string, to: Exclude<IncidentStatus, 'new'>) {
    setBusyId(id)
    start(async () => {
      try {
        if (to === 'in_progress') {
          const o = await getIncidentHandlerOptionsAction(id)
          if (!o.ok) return void toast.error(o.error)
          if (!o.data.hasHandler && o.data.status === 'new') return void setReceiving(o.data)
        }
        const r = await setIncidentStatusAction(id, to)
        if (!r.ok) return void toast.error(r.error)
        onDone()
      } finally {
        setBusyId(null)
      }
    })
  }

  const dialog = receiving ? (
    <ReceiveDialog
      key={receiving.id}
      data={receiving}
      onClose={() => setReceiving(null)}
      onDone={() => {
        setReceiving(null)
        onDone()
      }}
    />
  ) : null
  return { advance, pending, busyId, dialog }
}

function ReceiveDialog({ data, onClose, onDone }: { data: HandlerOptions; onClose: () => void; onDone: () => void }) {
  const [pending, start] = useTransition()
  const [kind, setKind] = useState<HandlerKind>('staff')
  // Mặc định là chính người bấm nếu họ nằm trong danh sách nhân viên của toà
  const [assigneeId, setAssigneeId] = useState(
    data.assignees.some((a) => a.id === data.currentUserId) ? data.currentUserId : '',
  )
  const [contactIds, setContactIds] = useState<string[]>([])

  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title="Giao xử lý sự cố" description={data.title} size="md">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Ai sẽ xử lý sự cố này? Sau khi giao, sự cố chuyển sang Đang xử lý.
        </p>
        <HandlerSuggestions
          title={data.title}
          description={data.description}
          staffIds={data.assignees.map((a) => a.id)}
          contactIds={data.contactOptions.map((c) => c.id)}
          chosenStaffId={assigneeId}
          chosenContactIds={contactIds}
          onPickStaff={(id) => {
            setKind('staff')
            setAssigneeId(id)
            setContactIds([])
          }}
          onPickContact={(id) => {
            setKind('external')
            setAssigneeId('')
            setContactIds((c) => [...c, id])
          }}
        />
        <HandlerKindField
          kind={kind}
          onKindChange={(k) => {
            setKind(k)
            if (k === 'external') setAssigneeId('')
            else setContactIds([])
          }}
          allowExternal={data.contactOptions.length > 0}
          staff={
            <OptionSelect
              id="receive-assignee"
              value={assigneeId}
              onValueChange={setAssigneeId}
              options={[
                { value: '', label: '— Chọn nhân viên —' },
                ...data.assignees.map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          }
          external={
            <ContactField
              options={data.contactOptions}
              value={contactIds}
              onChange={setContactIds}
              facilities={[]}
              label="Chọn thợ, nhà cung cấp"
            />
          }
        />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="button"
            disabled={pending || (!assigneeId && contactIds.length === 0)}
            onClick={() =>
              start(async () => {
                const r = await acceptIncidentAction(data.id, { assigneeId: assigneeId || null, contactIds })
                if (!r.ok) return void toast.error(r.error)
                toast.success('Đã giao xử lý')
                onDone()
              })
            }
          >
            Giao xử lý
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
