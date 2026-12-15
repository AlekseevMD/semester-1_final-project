import { ApiError, cancelBooking, getBookings } from '../api/client'
import type { Booking, BookingStatus } from '../models/types'
import { find } from './dom'
import { places } from './walk-format'

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function statusLabel(status: BookingStatus): string {
  return status === 'active' ? 'Действует' : 'Отменена'
}

export function bindBookings(
  titleFor: (id: string) => string,
  refreshCatalog: () => Promise<boolean>,
) {
  const dialog = find<HTMLDialogElement>('#bookings')
  const list = find('.bookings__list', dialog)
  const status = find('.bookings__status', dialog)
  const reload = find<HTMLButtonElement>('.bookings__refresh', dialog)
  const template = find<HTMLTemplateElement>('#booking-row')
  let records: Booking[] = []
  let busy = false
  let revision = 0

  function rowFor(booking: Booking) {
    const fragment = document.importNode(template.content, true)
    const row = find('.reservation', fragment)
    row.dataset.bookingId = booking.id
    row.dataset.status = booking.status
    const active = booking.status === 'active'
    const title = titleFor(booking.itemId)
    find('.reservation__title', row).textContent = title
    find('.reservation__status', row).textContent = statusLabel(booking.status)
    find('[data-testid="booking-name"]', row).textContent = booking.name
    find('[data-testid="booking-quantity"]', row).textContent = places(booking.quantity)
    find('.reservation__comment', row).textContent = booking.comment
    const time = find<HTMLTimeElement>('time', row)
    time.dateTime = booking.createdAt
    time.textContent = dateFormat.format(new Date(booking.createdAt))
    const button = find<HTMLButtonElement>('.reservation__cancel', row)
    if (active) {
      button.setAttribute(
        'aria-label',
        `Отменить заявку: ${title}, ${booking.name}, ${places(booking.quantity)}`,
      )
      button.addEventListener('click', () => void cancel(booking.id))
    } else button.remove()
    return row
  }

  function setBusy(value: boolean) {
    busy = value
    reload.setAttribute('aria-disabled', String(busy))
    list.setAttribute('aria-busy', String(busy))
    for (const button of list.querySelectorAll('button')) button.disabled = busy
  }

  function report(message: string, error = false) {
    status.textContent = message
    status.dataset.state = error ? 'error' : 'ready'
    reload.textContent = error ? 'Повторить обновление' : 'Обновить'
  }

  async function refresh(confirmed?: Booking): Promise<string> {
    const current = ++revision
    const cancelled = confirmed?.status === 'cancelled'
    const prefix = cancelled ? 'Заявка отменена. ' : ''
    if (confirmed) {
      // Даже при отказе следующего GET сохраняется подтверждённая сервером запись.
      records = cancelled
        ? records.map((entry) => (entry.id === confirmed.id ? confirmed : entry))
        : [confirmed, ...records.filter((entry) => entry.id !== confirmed.id)]
      list.replaceChildren(...records.map(rowFor))
    }
    setBusy(true)
    status.dataset.state = 'loading'
    status.textContent = prefix + 'Обновление заявок и свободных мест…'
    const [result, catalog] = await Promise.allSettled([getBookings(), refreshCatalog()])
    if (current !== revision) return 'Данные обновляются.'
    const errors: string[] = []
    if (result.status === 'fulfilled') {
      records = result.value
    } else {
      const reason: unknown = result.reason
      const detail = reason instanceof ApiError ? reason.message : 'Нет ответа сервера.'
      errors.push(`Не удалось обновить список заявок. ${detail}`)
    }
    if (catalog.status === 'rejected' || !catalog.value)
      errors.push('Не удалось обновить остаток мест.')
    list.replaceChildren(...records.map(rowFor))
    setBusy(false)
    const problem = errors.join(' ')
    report(prefix + (problem || (records.length ? '' : 'Заявок пока нет.')), Boolean(problem))
    return problem
  }

  async function cancel(id: string) {
    if (busy) return
    setBusy(true)
    status.dataset.state = 'loading'
    status.textContent = 'Отмена заявки…'
    try {
      const cancelled = await cancelBooking(id)
      await refresh(cancelled)
    } catch (error) {
      const reason =
        error instanceof ApiError && error.status
          ? `HTTP ${error.status}. ${error.message}`
          : 'Подтверждение от сервера не получено.'
      report(`${reason} Обновите список, чтобы проверить статус заявки.`, true)
    } finally {
      setBusy(false)
      if (dialog.open) status.focus()
    }
  }

  function load() {
    if (!busy) void refresh()
  }

  reload.addEventListener('click', load)
  find('[data-open="bookings"]').addEventListener('click', () => {
    dialog.showModal()
    dialog.scrollTop = 0
    load()
  })
  find('a', dialog).addEventListener('click', () => dialog.close())
  return refresh
}
