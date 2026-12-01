const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'

function mapChannelSearchItem(item) {
  const snippet = item.snippet || {}
  const thumbnails = snippet.thumbnails || {}
  const thumbnail = thumbnails.medium || thumbnails.high || thumbnails.default || null

  return {
    channelId: item.id?.channelId || item.id,
    title: snippet.title || 'Без названия',
    description: snippet.description || '',
    customUrl: snippet.customUrl || null,
    thumbnailUrl: thumbnail?.url || null,
    publishedAt: snippet.publishedAt || null,
  }
}

function createYoutubeService() {
  const apiKey = process.env.YOUTUBE_API_KEY

  async function searchChannels({ query, pageToken, maxResults = 20 }) {
    if (!apiKey) {
      const error = new Error('На сервере не настроен YOUTUBE_API_KEY')
      error.status = 503
      throw error
    }

    const url = new URL(`${YOUTUBE_API_BASE}/search`)
    url.search = new URLSearchParams({
      part: 'snippet',
      type: 'channel',
      q: query,
      maxResults: String(maxResults),
      key: apiKey,
      ...(pageToken ? { pageToken } : {}),
    }).toString()

    const response = await fetch(url)
    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      const reason = data.error?.errors?.[0]?.reason
      const message = reason === 'quotaExceeded'
        ? 'Исчерпан дневной лимит YouTube API. Попробуйте завтра.'
        : (data.error?.message || 'YouTube API вернул ошибку')
      const error = new Error(message)
      error.status = response.status === 403 ? 502 : response.status
      throw error
    }

    return {
      channels: (data.items || []).map(mapChannelSearchItem).filter((channel) => channel.channelId),
      nextPageToken: data.nextPageToken || null,
    }
  }

  return { searchChannels }
}

module.exports = createYoutubeService
