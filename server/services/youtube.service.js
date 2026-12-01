const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'

function mapChannelSearchItem(item) {
  const snippet = item.snippet || {}
  const thumbnails = snippet.thumbnails || {}

  const thumbnail =
    thumbnails.medium ||
    thumbnails.high ||
    thumbnails.default ||
    null

  return {
    channelId: item.id?.channelId || item.id,
    title: snippet.title || 'Без названия',
    description: snippet.description || '',
    customUrl: snippet.customUrl || null,
    thumbnailUrl: thumbnail?.url || null,
    publishedAt: snippet.publishedAt || null,
  }
}

function isoDurationToSeconds(value = '') {
  const match = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)

  if (!match) return 0

  return (
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0)
  )
}

function createYoutubeService() {
  const apiKey = process.env.YOUTUBE_API_KEY

  async function youtubeRequest(endpoint, params) {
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

      const message =
        reason === 'quotaExceeded'
          ? 'Исчерпан дневной лимит YouTube API. Попробуйте позже.'
          : data.error?.message || 'YouTube API вернул ошибку'

      const error = new Error(message)

      error.status =
        response.status === 403 ? 502 : response.status

      throw error
    }

    return data
  }

  // Поиск каналов
  async function searchChannels({
    query,
    pageToken,
    maxResults = 20,
  }) {
    const data = await youtubeRequest('search', {
      part: 'snippet',
      type: 'channel',
      q: query,
      maxResults: String(maxResults),
      ...(pageToken ? { pageToken } : {}),
    })

    return {
      channels: (data.items || [])
        .map(mapChannelSearchItem)
        .filter((channel) => channel.channelId),

      nextPageToken: data.nextPageToken || null,
    }
  }

  // Информация о канале
  async function getChannel(channelId) {
    const data = await youtubeRequest('channels', {
      part: 'snippet,statistics,contentDetails,brandingSettings',
      id: channelId,
    })

    const item = data.items?.[0]

    if (!item) {
      const error = new Error('YouTube-канал не найден')
      error.status = 404
      throw error
    }

    const snippet = item.snippet || {}
    const stats = item.statistics || {}
    const thumbs = snippet.thumbnails || {}
    const thumbnail =
      thumbs.high || thumbs.medium || thumbs.default || null

    const branding = item.brandingSettings || {}

    return {
      channelId: item.id,
      title: snippet.title || 'Без названия',
      description: snippet.description || '',
      customUrl: snippet.customUrl || null,
      thumbnailUrl: thumbnail?.url || null,
      bannerUrl: branding.image?.bannerExternalUrl || null,
      publishedAt: snippet.publishedAt || null,
      country: snippet.country || null,

      subscriberCount: stats.hiddenSubscriberCount
        ? null
        : stats.subscriberCount ?? null,

      videoCount: stats.videoCount ?? null,
      viewCount: stats.viewCount ?? null,

      uploadsPlaylistId:
        item.contentDetails?.relatedPlaylists?.uploads || null,
    }
  }

  // Видео из плейлиста загрузок канала
  async function getChannelVideos(
    uploadsPlaylistId,
    { pageToken, maxResults = 50 } = {}
  ) {
    if (!uploadsPlaylistId) {
      return {
        videos: [],
        nextPageToken: null,
      }
    }

    const playlist = await youtubeRequest('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId: uploadsPlaylistId,
      maxResults: String(maxResults),
      ...(pageToken ? { pageToken } : {}),
    })

    const ids = (playlist.items || [])
      .map(
        (item) =>
          item.contentDetails?.videoId ||
          item.snippet?.resourceId?.videoId
      )
      .filter(Boolean)

    let details = []

    if (ids.length) {
      const videoData = await youtubeRequest('videos', {
        part: 'snippet,contentDetails,statistics',
        id: ids.join(','),
      })

      details = videoData.items || []
    }

    const detailById = new Map(
      details.map((item) => [item.id, item])
    )

    const videos = (playlist.items || [])
      .map((item) => {
        const videoId =
          item.contentDetails?.videoId ||
          item.snippet?.resourceId?.videoId

        const detail = detailById.get(videoId)

        const snippet = detail?.snippet || item.snippet || {}
        const thumbnails = snippet.thumbnails || {}

        const thumb =
          thumbnails.medium ||
          thumbnails.high ||
          thumbnails.default ||
          null

        const stats = detail?.statistics || {}

        return {
          videoId,
          title: snippet.title || 'Без названия',
          description: snippet.description || '',
          thumbnailUrl: thumb?.url || null,

          publishedAt:
            detail?.snippet?.publishedAt ||
            item.contentDetails?.videoPublishedAt ||
            item.snippet?.publishedAt ||
            null,

          durationSeconds: isoDurationToSeconds(
            detail?.contentDetails?.duration || ''
          ),

          viewCount: stats.viewCount ?? null,
          likeCount: stats.likeCount ?? null,
          commentCount: stats.commentCount ?? null,
        }
      })
      .filter((video) => video.videoId)

    videos.sort(
      (a, b) =>
        new Date(b.publishedAt || 0) -
        new Date(a.publishedAt || 0)
    )

    return {
      videos,
      nextPageToken: playlist.nextPageToken || null,
    }
  }

  // Полная страница канала
  async function getChannelPage(channelId, options = {}) {
    const channel = await getChannel(channelId)

    const page = await getChannelVideos(
      channel.uploadsPlaylistId,
      options
    )

    return {
      channel,
      ...page,
    }
  }

  return {
    searchChannels,
    getChannelPage,
  }
}

module.exports = createYoutubeService