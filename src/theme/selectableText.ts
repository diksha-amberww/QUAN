import type { SxProps, Theme } from '@mui/material/styles'

/** Override global `user-select: none` on `body` for normal drag-to-select + copy. */
export const selectableTextSx: SxProps<Theme> = {
  userSelect: 'text',
  WebkitUserSelect: 'text',
  '& .MuiChip-root': {
    userSelect: 'text',
    WebkitUserSelect: 'text',
  },
}