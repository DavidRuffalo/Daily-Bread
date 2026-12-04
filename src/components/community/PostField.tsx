// The text field shared by new posts and replies.
import { useEffect, useRef, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { checkInId, goTo, useActions } from '../group/actions.ts'
import { postLimit } from './context.ts'
import { useSendPost } from './useSendPost.ts'

type Props = {
  parentId: string | null
  label: string
  submit: string
  inputId?: string
  autoFocus?: boolean
  // Takes in text offered from elsewhere on the page.
  acceptsShared?: boolean
}

export default function PostField({ parentId, label, submit, inputId, autoFocus, acceptsShared }: Props) {
  const { text, setText, sending, error, notice, send } = useSendPost(parentId)
  const { onShared } = useActions()
  const input = useRef<HTMLTextAreaElement>(null)
  const length = Array.from(text.trim()).length

  // Added after anything already typed; nothing is sent until the member says.
  const take = useRef((offered: string) => { void offered })
  useEffect(() => {
    take.current = (offered) => {
      setText(text.trim() ? `${text.trimEnd()}\n\n${offered}` : offered)
      input.current?.scrollIntoView({ block: 'center' })
      input.current?.focus({ preventScroll: true })
    }
  })
  useEffect(() => acceptsShared ? onShared((offered) => take.current(offered)) : undefined, [acceptsShared, onShared])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (length > postLimit) return
    // Focus waits in the field while the post is on its way.
    input.current?.focus()
    await send()
  }

  return (
    <Stack component="form" spacing={1} onSubmit={onSubmit} aria-label={label} aria-busy={sending}>
      <TextField id={inputId} label={label} multiline minRows={parentId ? 1 : 2} value={text} autoFocus={autoFocus}
        inputRef={input} onChange={(event) => setText(event.target.value)} error={length > postLimit}
        helperText={length > postLimit - 200 ? `${length} of ${postLimit} characters` : undefined}
        slotProps={{ htmlInput: { readOnly: sending } }} size={parentId ? 'small' : 'medium'} />
      {(!parentId || text || sending) && (
        <Button type="submit" variant={parentId ? 'outlined' : 'contained'} sx={{ alignSelf: 'flex-end', minHeight: 44 }}
          disabled={sending || !length || length > postLimit}>
          {sending ? 'Posting…' : submit}
        </Button>
      )}
      {error && <Alert severity="error">{error.message}</Alert>}
      {notice && (
        <Alert severity={notice.kind === 'needs_answer' || notice.kind === 'earlier' ? 'info' : 'success'}
          action={notice.kind === 'needs_answer'
            ? <Button color="inherit" onClick={() => goTo(checkInId)}>Answer it</Button> : undefined}>
          {notice.text}
        </Alert>
      )}
    </Stack>
  )
}
