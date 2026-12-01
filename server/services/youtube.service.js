
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'

function durationSeconds(value = '') {
  const match = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)

  return match
    ? Number(match[1] || 0) * 3600 +
      Number(match[2] || 0) * 60 +
      Number(match[3] || 0)
    : 0
}

function mapChannel(item) {
  const snippet = item.snippet || {}
  const thumbs = snippet.thumbnails || {}

  return {
    channelId: item.id,
    title: snippet.title || 'Без названия',
    description: snippet.description || '',
    customUrl: snippet.customUrl || null,
    thumbnailUrl: (
      thumbs.high || thumbs.medium || thumbs.default || {}
    ).url || null,
    bannerUrl: item.brandingSettings?.image?.bannerExternalUrl || null,
    country: snippet.country || null,
    publishedAt: snippet.publishedAt || null,
    subscriberCount: item.statistics?.hiddenSubscriberCount
      ? null
      : item.statistics?.subscriberCount ?? null,
    videoCount: item.statistics?.videoCount ?? null,
    viewCount: item.statistics?.viewCount ?? null,
    uploadsPlaylistId:
      item.contentDetails?.relatedPlaylists?.uploads || null,
  }
}

function mapVideo(item) {
  const snippet = item.snippet || {}
  const thumbs = snippet.thumbnails || {}

  return {
    videoId: item.id,
    title: snippet.title || 'Без названия',
    description: snippet.description || '',
    thumbnailUrl: (
      thumbs.maxres ||
      thumbs.high ||
      thumbs.medium ||
      thumbs.default ||
      {}
    ).url || null,
    publishedAt: snippet.publishedAt || null,
    durationSeconds: durationSeconds(
      item.contentDetails?.duration || ''
    ),
    categoryId: snippet.categoryId || null,
    viewCount: item.statistics?.viewCount ?? null,
    likeCount: item.statistics?.likeCount ?? null,
    commentCount: item.statistics?.commentCount ?? null,
  }
}

function createYoutubeService() {
  const apiKey = process.env.YOUTUBE_API_KEY

  async function request(endpoint, params = {}) {
    if (!apiKey) {
      const error = new Error(
        'На сервере не настроен YOUTUBE_API_KEY'
      )
      error.status = 503
      throw error
    }

    const url = new URL(`${YOUTUBE_API_BASE}/${endpoint}`)

    url.search = new URLSearchParams({
      ...params,
      key: apiKey,
    }).toString()

    const response = await fetch(url)
    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      const reason = data.error?.errors?.[0]?.reason

      const error = new Error(
        reason === 'quotaExceeded'
          ? 'Исчерпан дневной лимит YouTube API. Попробуйте позже.'
          : data.error?.message || 'YouTube API вернул ошибку'
      )

      error.status = response.status === 403
        ? 502
        : response.status

      throw error
    }

    return data
  }

  async function searchChannels({
    query,
    pageToken,
    maxResults = 20,
  }) {
    const data = await request('search', {
      part: 'snippet',
      type: 'channel',
      q: query,
      maxResults: String(maxResults),
      ...(pageToken ? { pageToken } : {}),
    })

    return {
      channels: (data.items || [])
        .map((item) => ({
          channelId: item.id?.channelId,
          title: item.snippet?.title || 'Без названия',
          description: item.snippet?.description || '',
          customUrl: item.snippet?.customUrl || null,
          thumbnailUrl: (
            item.snippet?.thumbnails?.medium ||
            item.snippet?.thumbnails?.default ||
            {}
          ).url || null,
          publishedAt: item.snippet?.publishedAt || null,
        }))
        .filter((item) => item.channelId),

      nextPageToken: data.nextPageToken || null,
    }
  }

  async function getChannel(channelId) {
    const data = await request('channels', {
      part: 'snippet,statistics,contentDetails,brandingSettings',
      id: channelId,
    })

    if (!data.items?.length) {
      const error = new Error('YouTube-канал не найден')
      error.status = 404
      throw error
    }

    return mapChannel(data.items[0])
  }

  async function getPlaylistPage(playlistId, pageToken) {
    return request('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '50',
      ...(pageToken ? { pageToken } : {}),
    })
  }

  async function getVideoDetails(ids) {
    if (!ids.length) return []

    const data = await request('videos', {
      part: 'snippet,contentDetails,statistics',
      id: ids.join(','),
    })

    return (data.items || []).map(mapVideo)
  }

  async function getChannelPreview(channelId, { pageToken } = {}) {
    const channel = await getChannel(channelId)

    if (!channel.uploadsPlaylistId) {
      return {
        channel,
        videos: [],
        nextPageToken: null,
      }
    }

    const page = await getPlaylistPage(
      channel.uploadsPlaylistId,
      pageToken
    )

    const ids = (page.items || [])
      .map((item) => item.contentDetails?.videoId)
      .filter(Boolean)

    const videos = await getVideoDetails(ids)

    return {
      channel,
      videos,
      nextPageToken: page.nextPageToken || null,
    }
  }

  // Загружает все страницы плейлиста загрузок канала.
  async function getFullChannelSnapshot(channelId) {
    const channel = await getChannel(channelId)
    const videos = []

    if (channel.uploadsPlaylistId) {
      let pageToken
      let pageCount = 0

      do {
        const page = await getPlaylistPage(
          channel.uploadsPlaylistId,
          pageToken
        )

        const ids = (page.items || [])
          .map((item) => item.contentDetails?.videoId)
          .filter(Boolean)

        videos.push(...await getVideoDetails(ids))

        pageToken = page.nextPageToken || null
        pageCount += 1

        if (pageCount > 1000) {
          throw new Error(
            'Слишком много страниц видео для одного канала'
          )
        }
      } while (pageToken)
    }

    return { channel, videos }
  }

  return {
    searchChannels,
    getChannelPreview,
    getFullChannelSnapshot,
  }
}

module.exports = createYoutubeService
