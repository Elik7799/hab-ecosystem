import { useEffect } from 'react'

const API_URL = 'https://hab-ecosystem.onrender.com/api'

let wakeUpRequest = null

export default function ServerWakeUp() {
    useEffect(() => {
        if (!wakeUpRequest) {
            wakeUpRequest = fetch(`${API_URL}/health`, {
                method: 'GET',
                cache: 'no-store',
            }).catch((error) => {
                console.error('Не удалось разбудить сервер:', error)
                wakeUpRequest = null
            })
        }
    }, [])

    return null
}