import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
    CalendarDays,
    ListChecks,
    Users,
    Cinema,
    User,
    Tv,
    Film,
    PauseCircle,
    Bookmark,
    ChevronDown,
    House,
    Import,
    PlayCircle,
    RotateCcw,
} from 'lucide-react'

import { useAuth } from '../projects/elysium/context/ElysiumAuthContext'
import { getPageInfo } from '../projects'

/* ============================================================
   LMSium
   ============================================================ */
function LMSiumFooterContent({ page }) {
    return (
        <>
            <NavLink
                to="/lmsium"
                end
                className={({ isActive }) =>
                    `global-footer-button${isActive ? ' active' : ''}`
                }
            >
                <div className='global-footer-column'>
                    <CalendarDays />
                    <span className="global-footer-label">Ivents</span>
                </div>
            </NavLink>

            <NavLink
                to="/lmsium/tasks"
                className={({ isActive }) =>
                    `global-footer-button${isActive ? ' active' : ''}`
                }
            >
                <div className='global-footer-column'>
                    <ListChecks />
                    <span className="global-footer-label">Tasks</span>
                </div>
            </NavLink>
        </>
    )
}

/* ============================================================
   Elysium
   ============================================================ */
function ElysiumFooterContent({ page }) {
    const location = useLocation()

    const [openDropdown, setOpenDropdown] = useState(null)

    const isSeriesActive =
        location.pathname.includes('/elysium/my-series') ||
        location.pathname.includes('/elysium/planned-series') ||
        location.pathname.includes('/elysium/dropped-series')

    const isSocialActive =
        location.pathname.includes('/elysium/friends') ||
        location.pathname.includes('/elysium/match') ||
        location.pathname.includes('/elysium/profile') ||
        location.pathname.includes('/elysium/import')

    useEffect(() => {
        setOpenDropdown(null)
    }, [location.pathname])

    useEffect(() => {
        const handleClickOutside = (e) => {
            // ВАЖНО: убрали menuRef — проверяем ближайший контейнер дропдауна
            if (!e.target.closest('.global-footer-dropdown')) {
                setOpenDropdown(null)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const toggleDropdown = (name) => {
        setOpenDropdown(openDropdown === name ? null : name)
    }

    // Если открыт любой дропдаун — роутовые активные состояния подавляются
    const anyDropdownOpen = openDropdown !== null

    const isSeriesButtonActive =
        openDropdown === 'series' || (!anyDropdownOpen && isSeriesActive)

    const isSocialButtonActive =
        openDropdown === 'social' || (!anyDropdownOpen && isSocialActive)

    return (
        <>
            <NavLink
                to="/elysium"
                end
                className={({ isActive }) =>
                    !anyDropdownOpen && isActive
                        ? 'global-footer-button active'
                        : 'global-footer-button'
                }
                title="Главная"
            >
                <div className='global-footer-column'>
                    <House />
                    <span className="global-footer-label">Home</span>
                </div>
            </NavLink>

            <div className='global-footer-dropdown'>
                <button
                    type="button"
                    className={`global-footer-button ${isSeriesButtonActive ? 'active' : ''}`}
                    onClick={() => toggleDropdown('series')}
                    title="Сериалы"
                >
                    <div className='global-footer-row'>
                        <div className='global-footer-column'>
                            <Tv />
                            <span className="global-footer-label">Series</span>
                        </div>
                        <ChevronDown className="global-footer-chevron" />
                    </div>
                </button>
                {openDropdown === 'series' && (
                    <div className="global-footer-dropdown-menu">
                        <NavLink to="/elysium/my-series" className="global-footer-dropdown-item">
                            <Tv size={16} /> Смотрю
                        </NavLink>
                        <NavLink to="/elysium/planned-series" className="global-footer-dropdown-item">
                            <Bookmark size={16} /> Буду смотреть
                        </NavLink>
                        <NavLink to="/elysium/dropped-series" className="global-footer-dropdown-item">
                            <PauseCircle size={16} /> Перестал
                        </NavLink>
                    </div>
                )}
            </div>

            <NavLink
                to="/elysium/my-movies"
                className={({ isActive }) =>
                    !anyDropdownOpen && isActive
                        ? 'global-footer-button active'
                        : 'global-footer-button'
                }
                title="Мои фильмы"
            >
                <div className='global-footer-column'>
                    <Film />
                    <span className="global-footer-label">Films</span>
                </div>
            </NavLink>

            <div className='global-footer-dropdown'>
                <button
                    type="button"
                    className={`global-footer-button ${isSocialButtonActive ? 'active' : ''}`}
                    onClick={() => toggleDropdown('social')}
                    title="Социальное"
                >
                    <div className='global-footer-row'>
                        <div className='global-footer-column'>
                            <Users />
                            <span className="global-footer-label">Soc</span>
                        </div>
                        <ChevronDown className="global-footer-chevron" />
                    </div>
                </button>
                {openDropdown === 'social' && (
                    <div className="global-footer-dropdown-menu global-footer-dropdown-menu-right">
                        <NavLink to="/elysium/friends" className="global-footer-dropdown-item">
                            <Users size={16} /> Друзья
                        </NavLink>
                        <NavLink to="/elysium/match" className="global-footer-dropdown-item">
                            <Cinema size={16} /> Кино-Подбор
                        </NavLink>
                        <div className="global-footer-dropdown-divider" />
                        <NavLink to="/elysium/import" className="global-footer-dropdown-item">
                            <Import size={16} /> Импорт
                        </NavLink>
                        <div className="global-footer-dropdown-divider" />
                        <NavLink to="/elysium/profile" className="global-footer-dropdown-item">
                            <User size={16} /> Профиль
                        </NavLink>
                    </div>
                )}
            </div>
        </>
    )
}

/* ============================================================
   YouSium
   ============================================================ */
function YousiumFooterContent({ page }) {
    return (
        <>
            <NavLink
                to="/yousium"
                end
                className={({ isActive }) =>
                    `global-footer-button${isActive ? ' active' : ''}`
                }
            >
                <div className='global-footer-column'>
                    <House />
                    <span className="global-footer-label">Home</span>
                </div>
            </NavLink>

            <NavLink
                to="/yousium/watching"
                className={({ isActive }) =>
                    `global-footer-button${isActive ? ' active' : ''}`
                }
            >
                <div className='global-footer-column'>
                    <PlayCircle />
                    <span className="global-footer-label">Watch</span>
                </div>
            </NavLink>
        </>
    )
}

/* ============================================================
   Карта: project -> компонент футера.
   Если проекта нет в карте (buckshot) — футер не рендерится.
   ============================================================ */
const FOOTERS = {
    lmsium: LMSiumFooterContent,
    elysium: ElysiumFooterContent,
    yousium: YousiumFooterContent,
}


export default function GlobalFooter() {
    const { pathname } = useLocation()
    const { user } = useAuth()
    const page = getPageInfo(pathname)

    const footerRef = useRef(null)

    const [indicator, setIndicator] = useState({
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        visible: false
    })

    const Content = page?.project ? FOOTERS[page.project] : null

    useLayoutEffect(() => {
        const footer = footerRef.current
        if (!footer) return

        const updateIndicator = () => {
            const active = footer.querySelector(
                '.global-footer-button.active'
            )

            if (!active) {
                setIndicator(prev => ({
                    ...prev,
                    visible: false
                }))
                return
            }

            const footerRect = footer.getBoundingClientRect()
            const activeRect = active.getBoundingClientRect()
            console.log({
                pathname,
                activeText: active.textContent,
                activeHref: active.getAttribute('href'),
                x: activeRect.left - footerRect.left
            })
            setIndicator({
                x: activeRect.left - footerRect.left,
                y: activeRect.top - footerRect.top,
                width: activeRect.width,
                height: activeRect.height,
                visible: true
            })
        }

        updateIndicator()

        const observer = new MutationObserver(updateIndicator)

        observer.observe(footer, {
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        })

        const resizeObserver = new ResizeObserver(updateIndicator)

        resizeObserver.observe(footer)

        footer.querySelectorAll('.global-footer-button').forEach(button => {
            resizeObserver.observe(button)
        })

        return () => {
            observer.disconnect()
            resizeObserver.disconnect()
        }
    }, [pathname, page?.project])

    if (!user || !Content) return null

    return (
        <div
            ref={footerRef}
            className="global-footer"
            aria-label={`Навигация ${page?.title ?? ''}`}
            style={{ '--main-color': page?.color }}
        >
            <div
                className="global-footer-indicator"
                style={{
                    width: indicator.width,
                    height: indicator.height,
                    transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
                    opacity: indicator.visible ? 1 : 0
                }}
            />

            <Content page={page} user={user} />
        </div>
    )
}
