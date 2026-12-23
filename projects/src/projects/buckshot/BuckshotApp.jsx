import { useState } from 'react'
import { Target, Settings2 } from 'lucide-react'
import './BuckshotApp.css'
import './BuckshotAppMobile.css'

export default function BuckshotApp() {
    const [isSetup, setIsSetup] = useState(true)
    const [liveCount, setLiveCount] = useState(2)
    const [blankCount, setBlankCount] = useState(2)

    const [shells, setShells] = useState([])
    const [currentIndex, setCurrentIndex] = useState(0)

    const startGame = () => {
        const total = liveCount + blankCount
        setShells(Array(total).fill('unknown'))
        setCurrentIndex(0)
        setIsSetup(false)
    }

    const resetGame = () => {
        setIsSetup(true)
        setShells([])
        setCurrentIndex(0)
    }

    const toggleShellState = (index) => {
        if (index < currentIndex) return

        const currentState = shells[index]
        let nextState = 'unknown'

        const currentLiveMarks = shells.filter(s => s === 'live').length
        const currentBlankMarks = shells.filter(s => s === 'blank').length

        if (currentState === 'unknown') {
            if (currentLiveMarks < liveCount) {
                nextState = 'live'
            } else if (currentBlankMarks < blankCount) {
                nextState = 'blank'
            } else {
                return
            }
        }
        else if (currentState === 'live') {
            if (currentBlankMarks < blankCount) {
                nextState = 'blank'
            } else {
                nextState = 'unknown'
            }
        }
        else if (currentState === 'blank') {
            nextState = 'unknown'
        }

        setShells((prev) => {
            const next = [...prev]
            next[index] = nextState
            return next
        })
    }

    const shoot = () => {
        const currentShell = shells[currentIndex]
        if (!currentShell || currentShell === 'unknown') return

        if (currentShell === 'live') setLiveCount(prev => prev - 1)
        if (currentShell === 'blank') setBlankCount(prev => prev - 1)

        setShells((prev) => {
            const next = [...prev]
            next.splice(currentIndex, 1)
            return next
        })

    }

    const getProbabilities = () => {
        const remainingSlots = shells.length - currentIndex
        if (remainingSlots <= 0) return { live: 0, blank: 0 }

        const currentShell = shells[currentIndex]

        if (currentShell === 'live') return { live: 100, blank: 0 }
        if (currentShell === 'blank') return { live: 0, blank: 100 }

        const knownLiveLeft = shells.slice(currentIndex).filter(s => s === 'live').length
        const knownBlankLeft = shells.slice(currentIndex).filter(s => s === 'blank').length

        const liveLeft = Math.max(0, liveCount - knownLiveLeft)
        const blankLeft = Math.max(0, blankCount - knownBlankLeft)

        const totalUnknownPool = liveLeft + blankLeft

        if (totalUnknownPool === 0) return { live: 0, blank: 0 }

        return {
            live: Math.round((liveLeft / totalUnknownPool) * 100),
            blank: Math.round((blankLeft / totalUnknownPool) * 100)
        }
    }

    const probs = getProbabilities()

    const isCurrentShellUnknown = shells[currentIndex] === 'unknown' || !shells[currentIndex]
    const isGameOver = currentIndex >= shells.length

    const currentLiveMarks = shells.filter(s => s === 'live').length
    const currentBlankMarks = shells.filter(s => s === 'blank').length
    const canMarkLive = currentLiveMarks < liveCount
    const canMarkBlank = currentBlankMarks < blankCount

    if (isSetup) {
        return (
            <div className="global-app">
                <div className='buckshot-main'>
                    <p className='buckshot-title'>Настройка раунда</p>
                    <div className="buckshot-setup">
                        <div className="buckshot-setup-group">
                            <p className="buckshot-subtitle buckshot-subtitle-live">Боевые</p>
                            <div className="buckshot-setup-controls">
                                <button className='buckshot-setup-button' onClick={() => setLiveCount(Math.max(0, liveCount - 1))}>-</button>
                                <span className='buckshot-setup-span'>{liveCount}</span>
                                <button className='buckshot-setup-button' onClick={() => setLiveCount(Math.min(8, liveCount + 1))}>+</button>
                            </div>
                        </div>

                        <div className="buckshot-setup-group">
                            <p className="buckshot-subtitle buckshot-subtitle-blank">Холостые</p>
                            <div className="buckshot-setup-controls">
                                <button className='buckshot-setup-button' onClick={() => setBlankCount(Math.max(0, blankCount - 1))}>-</button>
                                <span className='buckshot-setup-span'>{blankCount}</span>
                                <button className='buckshot-setup-button' onClick={() => setBlankCount(Math.min(8, blankCount + 1))}>+</button>
                            </div>
                        </div>

                        <button
                            className="buckshot-button"
                            onClick={startGame}
                            disabled={liveCount + blankCount === 0 || liveCount + blankCount > 8}
                        >
                            Начать
                        </button>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="global-app">
            <div className='buckshot-main'>
                <p className='buckshot-title'>{shells.length - currentIndex} патр.</p>
                <div className="buckshot-stats">
                    <div className="buckshot-stat-box buckshot-live-stat">
                        <span className="buckshot-stat-title buckshot-stat-title-live">БОЕВЫХ</span>
                        <span className="buckshot-stat-value">{liveCount}</span>
                    </div>
                    <div className="buckshot-stat-box buckshot-blank-stat">
                        <span className="buckshot-stat-title buckshot-stat-title-blank">ХОЛОСТЫХ</span>
                        <span className="buckshot-stat-value">{blankCount}</span>
                    </div>
                </div>
                <div className="buckshot-probs">
                    <div className="buckshot-prob-bar buckshot-live-bar" style={{ width: `${probs.live}%` }}>
                        {probs.live > 10 && `${probs.live}%`}
                    </div>
                    <div className={`buckshot-prob-bar buckshot-blank-bar ${probs.blank === 100 ? 'full' : ''}`} style={{ width: `${probs.blank}%` }}>
                        {probs.blank > 10 && `${probs.blank}%`}
                    </div>
                </div>
                <div className="buckshot-track">
                    {shells.map((state, index) => {
                        const isFired = index < currentIndex
                        const isCurrent = index === currentIndex

                        return (
                            <div
                                key={index}
                                className={`buckshot-shell ${state} ${isFired ? 'fired' : ''} ${isCurrent ? 'current' : ''}`}
                                onClick={() => toggleShellState(index)}
                            >
                                <div className="buckshot-shell-inner">
                                    {state === 'live' && <span className="buckshot-icon">💥</span>}
                                    {state === 'blank' && <span className="buckshot-icon">💨</span>}
                                    {state === 'unknown' && <span className="buckshot-icon">?</span>}
                                </div>
                                <span className="buckshot-index">{index + 1}</span>
                            </div>
                        )
                    })}
                </div>
                {isGameOver && <div>Ствол пуст!</div>}
                <div className="buckshot-actions">
                    {!isGameOver && <button
                        className="buckshot-action-btn shoot"
                        onClick={shoot}
                        disabled={isCurrentShellUnknown}
                    >
                        <Target size={18} />
                        {isCurrentShellUnknown ? 'Выстрел (выберите патрон)' : 'Выстрел'}
                    </button>}

                    <button className="buckshot-action-btn reset" onClick={resetGame}>
                        <Settings2 size={18} />
                        Новый раунд
                    </button>
                </div>
            </div>
        </div>
    )
}