import { useState } from 'react';
import Icon from '../../../components/ui/Icon';
import { safeAssetSrc } from '../../appearance/appearanceUtils';

export default function MediaThumbnail({ item, className = '', iconSize = 26 }) {
  const [errored, setErrored] = useState(false);
  const safeSrc = safeAssetSrc(item?.url);

  if (item?.type === 'image' && safeSrc && !errored) {
    return (
      <img
        src={safeSrc}
        alt={item.alt || item.name}
        loading="lazy"
        onError={() => setErrored(true)}
        className={`tw-h-full tw-w-full tw-object-cover ${className}`}
      />
    );
  }

  if (item.type === 'video') {
    return (
      <div className="tw-flex tw-h-full tw-w-full tw-flex-col tw-items-center tw-justify-center tw-gap-1.5 tw-bg-[var(--c-page)] tw-text-muted">
        <Icon name="video" size={iconSize} />
        <span className="tw-text-[11px] tw-font-medium tw-uppercase tw-tracking-wide">
          {item.duration ? `Video · ${item.duration}` : 'Video'}
        </span>
      </div>
    );
  }

  return (
    <div className="tw-flex tw-h-full tw-w-full tw-flex-col tw-items-center tw-justify-center tw-gap-1.5 tw-bg-[var(--c-page)] tw-text-muted">
      <Icon name={item.type === 'image' ? 'image' : 'file'} size={iconSize} />
      <span className="tw-text-[11px] tw-font-medium tw-uppercase tw-tracking-wide">
        {item.name?.split('.').pop()?.slice(0, 5) || 'File'}
      </span>
    </div>
  );
}
