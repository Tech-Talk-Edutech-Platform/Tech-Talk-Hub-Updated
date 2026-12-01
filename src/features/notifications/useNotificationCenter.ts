import { toast } from 'react-hot-toast'

import {
  useMarkNotificationsRead,
  useNotifications,
  type AppNotification,
} from './api'

export const desktopAlertsSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window

/** A desktop alert when the dashboard is in a background tab. */
function alertDesktop(notification: AppNotification) {
  if (
    !desktopAlertsSupported() ||
    Notification.permission !== 'granted' ||
    document.visibilityState === 'visible'
  ) {
    return
  }
  try {
    const alert = new Notification('Tech Talk Hub', {
      body: notification.message,
      tag: notification.id,
      icon: '/favicon.ico',
    })
    alert.addEventListener('click', () => {
      window.focus()
      alert.close()
    })
  } catch {
    // Some mobile browsers only allow alerts from a service worker.
  }
}

/**
 * One per dashboard: loads the signed-in person's notifications and, as new
 * ones arrive, shows a toast (and a desktop alert in a background tab).
 */
export function useNotificationCenter(userId: string) {
  const notifications = useNotifications(userId, (notification) => {
    toast(notification.message, { icon: '🔔', duration: 8000 })
    alertDesktop(notification)
  })
  const markRead = useMarkNotificationsRead(userId)
  const items = notifications.data ?? []
  return {
    items,
    unread: items.filter((item) => !item.read).length,
    loading: notifications.isPending,
    error: notifications.isError ? notifications.error : null,
    markRead: (ids: readonly string[] | null) => markRead.mutate(ids),
  }
}

export type NotificationCenter = ReturnType<typeof useNotificationCenter>
