import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { KITCHEN_PHOTO } from '@/lib/photos';
import { useIsDesktop } from '@/lib/use-media-query';

// What the page of a distributor shows before anything of it is known. Kept small and apart from
// the page: it travels with the first load (src/router.tsx), so a phone on a slow network sees
// the cover while the page and Firebase are still downloading.

export const PHOTO_CLASS =
  'absolute inset-0 size-full object-cover object-[50%_22%] brightness-(--photo-brightness)';

/** Phone: the photo and its veil. The same for every distributor, so it also shows while loading. */
export function PhoneCover({ alt = '' }: { alt?: string }) {
  return (
    <>
      <img
        {...KITCHEN_PHOTO}
        sizes="100vw"
        alt={alt}
        fetchPriority="high"
        className={PHOTO_CLASS}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-b from-band/0 from-15% to-band/85"
      />
    </>
  );
}

/**
 * The shape of the cover and of the two cards, so nothing jumps when the data arrives; a screen
 * tall at least, so the footer is not seen moving down. A phone already shows the cover photo,
 * the same for every distributor.
 */
export function DistributorSkeleton() {
  const isDesktop = useIsDesktop();
  return (
    <LoadingRegion label="Cargando la distribuidora" className="flex min-h-dvh flex-1 flex-col">
      {isDesktop ? (
        <Bone className="mx-auto mt-4 h-100 w-full max-w-7xl rounded-3xl" />
      ) : (
        <div className="relative h-82 overflow-hidden rounded-b-2xl bg-muted">
          <PhoneCover />
        </div>
      )}
      <div className="mx-auto w-full max-w-7xl px-4 lg:px-8">
        <Bone className="relative -mt-8 h-18 rounded-xl lg:mt-8 lg:max-w-136" />
        <Bone className="mt-8 h-9 w-56" />
        <Bone className="mt-4 h-52 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}
