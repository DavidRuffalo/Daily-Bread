// Name, description, icon, and banner.
import Box from '@mui/material/Box'
import Slider from '@mui/material/Slider'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { IdentityDraft } from '../../lib/config/draft.ts'
import { bannerKeys, bannerLabels, iconKeys, iconLabels } from '../../lib/identity.ts'
import { groupBanners, groupIcons } from '../../lib/identityAssets.ts'
import TileGroup from './TileGroup.tsx'

type Props = {
  value: IdentityDraft
  onChange: (patch: Partial<IdentityDraft>) => void
  errors: Record<string, string>
}

export default function IdentitySection({ value, onChange, errors }: Props) {
  return (
    <Stack spacing={2.5}>
      <TextField id="field-name" label="Group name" required value={value.name} error={!!errors.name}
        helperText={errors.name} onChange={(event) => onChange({ name: event.target.value })} />
      <TextField id="field-description" label="Description" multiline minRows={2} value={value.description}
        error={!!errors.description} helperText={errors.description ?? 'Optional. What is this group for?'}
        onChange={(event) => onChange({ description: event.target.value })} />
      <TileGroup path="icon_key" legend="Icon" min={48} pictureOnly selected={[value.iconKey]}
        onSelect={(iconKey) => onChange({ iconKey })}
        options={iconKeys.map((key) => {
          const Icon = groupIcons[key]
          return { value: key, title: iconLabels[key], picture: <Icon /> }
        })} />
      <TileGroup path="banner_key" legend="Banner" min={110} selected={[value.bannerKey]}
        onSelect={(bannerKey) => onChange({ bannerKey })}
        options={bannerKeys.map((key) => ({
          value: key, title: bannerLabels[key],
          picture: <Box component="img" src={groupBanners[key]} alt=""
            sx={{ width: '100%', height: 48, objectFit: 'cover', borderRadius: 0.5, mt: 3 }} />,
        }))} />
      <Box>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Banner position</Typography>
        <Box sx={{ px: 1 }}>
          <Slider aria-label="Banner position, top to bottom" value={value.bannerFocusY} min={0} max={100}
            onChange={(_, next) => onChange({ bannerFocusY: next as number })} />
        </Box>
      </Box>
    </Stack>
  )
}
