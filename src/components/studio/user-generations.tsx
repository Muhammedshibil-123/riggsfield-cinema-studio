import {
  JustifiedGallery,
  type JustifiedGalleryProps,
} from "./gallery/justified-gallery"

/**
 * UserGenerations — THE component for any browsable feed of the current user's
 * own generations. Everything the feed needs (virtualized justified gallery,
 * hover actions, the detail lightbox, generating/failed tiles, density control,
 * day sections, selection, infinite scroll) lives inside; screens render this,
 * never the gallery folder.
 */
export type UserGenerationsProps = JustifiedGalleryProps

export function UserGenerations(props: UserGenerationsProps) {
  return <JustifiedGallery {...props} />
}
