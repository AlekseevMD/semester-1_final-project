import { ApiError, createBooking, getBookings, matchesRequest } from '../api/client'
import type { Booking, CreateBookingRequest } from '../models/types'
import { validateBookingForm } from '../domain/validation'
import { draftStorage, isDraft } from '../storage/draft'
import { find } from './dom'
import { places } from './walk-format'

export function bindBookingForm(
  form: HTMLFormElement,
  details: HTMLDialogElement,
  refresh: () => Promise<boolean>,
  refreshBookings: (created?: Booking) => Promise<string>,
) {
  const itemId = find<HTMLInputElement>('[name="itemId"]', form)
  const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.booking__input')
  const comment = find<HTMLTextAreaElement>('[name="comment"]', form)
  const commentCount = find('[data-testid="comment-count"]', form)
  const notice = find('.booking__notice', form)
  const submit = find<HTMLButtonElement>('[type="submit"]', form)
  const reset = find<HTMLButtonElement>('[type="reset"]', form)
  const saveDraft = find<HTMLButtonElement>('[data-testid="save-draft"]', form)
  const feedback = find('[data-testid="draft-feedback"]', form)
  const draftStatus = find('[data-testid="draft-status"]')
  const retry = find<HTMLButtonElement>('[data-testid="retry-refresh"]', form)
  const check = find<HTMLButtonElement>('[data-testid="check-booking"]', form)
  const close = find<HTMLButtonElement>('.panel__close', details)
  let busy = false
  let selectedId = ''
  let unconfirmed: CreateBookingRequest | undefined

  function notify(state: 'loading' | 'success' | 'error', message: string) {
    notice.dataset.state = state
    notice.textContent = message
  }

  function showCommentLength(value: string) {
    commentCount.textContent = `Комментарий: ${value.length} / ${comment.maxLength}`
  }

  comment.addEventListener('input', () => showCommentLength(comment.value))

  function setBusy(value: boolean) {
    busy = value
    form.setAttribute('aria-busy', String(value))
    for (const button of [submit, reset, retry, check, close, saveDraft]) button.disabled = value
    for (const field of fields) field.readOnly = value
  }

  function fieldError(name: string, message: string) {
    const field = find(`[name="${name}"]`, form)
    find(`#${name}-error`, form).textContent = message
    if (message) {
      field.setAttribute('aria-invalid', 'true')
      field.focus()
    } else {
      field.removeAttribute('aria-invalid')
    }
  }

  function clearMessages() {
    for (const field of fields) fieldError(field.name, '')
    notice.textContent = ''
    retry.hidden = true
    check.hidden = true
    unconfirmed = undefined
  }

  function setWalk(id = '') {
    if (selectedId !== id) {
      clearMessages()
      feedback.textContent = ''
    }
    selectedId = id
    itemId.value = id
  }

  function restoreDraft(): string | undefined {
    const result = draftStorage.read()
    if (!result.ok) {
      draftStatus.dataset.state = 'error'
      draftStatus.textContent =
        result.reason === 'invalid'
          ? 'Черновик повреждён. Заполните форму заново.'
          : 'Браузер не разрешил прочитать черновик. Бронирование доступно.'
      return
    }
    const draft = result.value
    if (!draft) return
    for (const name of ['name', 'email', 'quantity', 'comment'] as const) {
      find<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`, form).value = draft[name]
    }
    showCommentLength(comment.value)
    return draft.itemId
  }

  function removeDraft() {
    const removed = draftStorage.remove()
    const message = removed
      ? ''
      : 'Не удалось удалить черновик из браузера. При перезагрузке он может появиться снова.'
    for (const target of [draftStatus, feedback]) {
      target.dataset.state = 'error'
      target.textContent = message
    }
  }

  saveDraft.addEventListener('click', () => {
    if (busy) return
    const draft = Object.fromEntries(new FormData(form))
    const saved = isDraft(draft) && draft.itemId === selectedId && draftStorage.save(draft)
    feedback.dataset.state = saved ? 'success' : 'error'
    feedback.textContent = saved
      ? 'Черновик сохранён в этом браузере.'
      : 'Не удалось сохранить черновик. Проверьте доступ к хранилищу и свободное место.'
    if (saved) draftStatus.textContent = ''
  })

  async function refreshAfterSave(created?: Booking) {
    notify('loading', 'Заявка сохранена. Обновление списка и свободных мест…')
    const problem = await refreshBookings(created)
    retry.hidden = !problem
    notify(
      problem ? 'error' : 'success',
      problem
        ? `Заявка сохранена. ${problem} Повторно отправлять заявку не нужно.`
        : 'Заявка сохранена. Список и количество свободных мест обновлены.',
    )
  }

  async function runOnce(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
      if (details.open && document.activeElement === document.body && notice.textContent) {
        notice.focus()
      }
    }
  }

  async function send() {
    clearMessages()
    const result = validateBookingForm(new FormData(form))
    if (!result.ok) {
      if (result.field && result.field !== 'itemId') fieldError(result.field, result.message)
      else notify('error', result.message)
      return
    }
    if (result.value.itemId !== selectedId) {
      notify('error', 'Выберите прогулку заново.')
      return
    }

    notify('loading', 'Отправка заявки…')
    let created: Booking
    try {
      created = await createBooking(result.value)
    } catch (error) {
      if (error instanceof ApiError && error.status) {
        notify('error', `HTTP ${error.status}. ${error.message}`)
        if (error.status === 409) {
          fieldError(
            'quantity',
            `Выберите меньше мест или другую прогулку. Запрошено: ${places(result.value.quantity)}.`,
          )
          await refresh()
        }
      } else {
        unconfirmed = result.value
        check.hidden = false
        const reason = error instanceof ApiError ? error.message : 'Нет подтверждения от сервера.'
        notify('error', `${reason} Перед повтором проверьте, есть ли заявка в списке.`)
      }
      return
    }
    // Сброс формы вручную снимает выбор, поэтому после успеха очищаются только поля ввода.
    for (const field of fields) field.value = field.defaultValue
    showCommentLength(comment.value)
    removeDraft()
    await refreshAfterSave(created)
  }

  async function checkBooking() {
    const request = unconfirmed
    if (!request) return
    notify('loading', 'Проверка списка заявок…')
    try {
      const bookings = await getBookings()
      const match = bookings.find((entry) => matchesRequest(entry, request))
      if (match) {
        const time = new Date(match.createdAt).toLocaleString('ru-RU')
        notify(
          'success',
          `В списке есть активная заявка с такими же данными от ${time}. Проверьте время перед повтором.`,
        )
        await refresh()
      } else {
        notify('error', 'В списке пока нет активной заявки с такими данными.')
      }
    } catch {
      notify(
        'error',
        'Не удалось проверить список заявок. Повторите проверку после восстановления связи.',
      )
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    void runOnce(send)
  })
  form.addEventListener('reset', (event) => {
    if (busy) event.preventDefault()
    else {
      showCommentLength(comment.defaultValue)
      removeDraft()
    }
  })
  details.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault()
  })
  for (const field of fields) {
    field.addEventListener('input', () => {
      feedback.textContent = ''
      fieldError(field.name, '')
      if (retry.hidden && check.hidden) notice.textContent = ''
    })
  }
  retry.addEventListener('click', () => void runOnce(refreshAfterSave))
  check.addEventListener('click', () => void runOnce(checkBooking))
  return {
    setWalk,
    restoreDraft,
    get busy() {
      return busy
    },
  }
}
