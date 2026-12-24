import React, { useEffect, useState } from 'react'

const initialsOf = name => (name || '?').split(' ').filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase()

/* Fills an avatar circle with the person's photo, falling back to initials
   when there's no photo or it fails to load (instead of showing alt text). */
export default function AvatarFill({ url, name }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [url])
  if (url && !failed) {
    return (
      <img
        src={url} alt="" loading="lazy" onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    )
  }
  return <>{initialsOf(name)}</>
}
