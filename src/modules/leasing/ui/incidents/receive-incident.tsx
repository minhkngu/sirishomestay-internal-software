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

/**
 * Chuyển trạng thái sự cố từ danh sách, bảng hoặc popup. "Nhận xử lý" mà sự cố chưa có người xử lý thì
 * mở popup chọn nhân viên hoặc bên ngoài trước; đã có người xử lý hoặc bước khác thì đổi trạng thái luôn.
 */
export function useAdvanceIncident(onDone: () => void) {
  const [pending, start] = useTransition()
  const [receiving, setReceiving] = useState<HandlerOptions | null>(null)

  function advance(id: string, to: Exclude<IncidentStatus, 'new'>) {
    start(async () => {
      if (to === 'in_progress') {
        const o = await getIncidentHandlerOptionsAction(id)
        if (!o.ok) return void toast.error(o.error)
        if (!o.data.hasHandler && o.data.status === 'new') return void setReceiving(o.data)
      }
      const r = await setIncidentStatusAction(id, to)
      if (!r.ok) return void toast.error(r.error)
      onDone()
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
  return { advance, pending, dialog }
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
    <FormDialog open onOpenChange={(o) => !o && onClose()} title="Nhận xử lý sự cố" description={data.title} size="md">
      <div className="space-y-3">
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
                toast.success('Đã nhận xử lý')
                onDone()
              })
            }
          >
            Nhận xử lý
          </Button>
        </div>
      </div>
    </FormDialog>
  )
}
