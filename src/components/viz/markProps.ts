// For a hovered mark inside a chart drawn as one image. MUI's tooltip would label
// the mark itself, which a shape may not carry; the chart's summary and its table
// already give these values to assistive technology.
export const markProps = { 'aria-label': undefined } as const
