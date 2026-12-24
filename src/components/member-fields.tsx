'use client'

import { PeopleField, type PersonOption } from '@/components/people-field'
import { RequiredMark } from '@/components/required-mark'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { MEMBER_ROLE_LABELS } from '@/domain/members'

/**
 * Hai ô "Người thực hiện" và "Người theo dõi" của form công việc và sự cố.
 * Người đang thao tác không có tên trong cả hai ô thì cảnh báo: lưu xong sẽ không mở lại được.
 */
export function MemberFields({
  subject,
  people,
  currentUserId,
  assigneeIds,
  followerIds,
  onAssigneesChange,
  onFollowersChange,
}: {
  /** 'việc' | 'sự cố' */
  subject: 'việc' | 'sự cố'
  people: PersonOption[]
  currentUserId: string
  assigneeIds: string[]
  followerIds: string[]
  onAssigneesChange: (ids: string[]) => void
  onFollowersChange: (ids: string[]) => void
}) {
  const missingMe = !assigneeIds.includes(currentUserId) && !followerIds.includes(currentUserId)
  return (
    <div className="grid content-start gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>
          {MEMBER_ROLE_LABELS.assignee} <RequiredMark />
        </Label>
        <PeopleField
          label="Chọn người thực hiện"
          options={people}
          value={assigneeIds}
          taken={followerIds}
          onChange={onAssigneesChange}
        />
        <p className="text-xs text-muted-foreground">Làm việc, đổi trạng thái, sửa, xoá và đổi người.</p>
        {missingMe && (
          <div role="alert" className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-900">
            <p className="text-xs">
              Bạn chưa có tên trong {subject} này. Lưu xong bạn sẽ không xem được nữa. Thêm mình vào ít nhất Người theo
              dõi nếu muốn xem tiếp.
            </p>
            {people.some((p) => p.id === currentUserId) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onFollowersChange([...followerIds, currentUserId])}
              >
                Thêm tôi vào theo dõi
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>{MEMBER_ROLE_LABELS.follower}</Label>
        <PeopleField
          label="Chọn người theo dõi"
          options={people}
          value={followerIds}
          taken={assigneeIds}
          onChange={onFollowersChange}
        />
        <p className="text-xs text-muted-foreground">Chỉ xem và trao đổi, không sửa hay đổi trạng thái được.</p>
      </div>
    </div>
  )
}
