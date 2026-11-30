import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ProfileAvatar } from '@/components/ProfileAvatar'
import { WorkspacePageHeader } from '@/components/WorkspacePageHeader'
import { Button, Card, CardContent, Icon, Input, Modal, Textarea, useToast } from '@/components/ui'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import type { FriendConnection, FriendMessage, PublicLearnerSearchResult } from '@/lib/social'

interface ShareableReviewer {
  id: string
  title: string
  subject: string
  folderId: string | null
  folderName: string
}

interface StudyGroup {
  block_id: string
  name: string
  member_count: number
}

interface StudyGroupMessage {
  message_id: string
  sender_id: string
  body: string
  created_at: string
}

export default function FriendsPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [connections, setConnections] = useState<FriendConnection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connectionRefreshError, setConnectionRefreshError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<FriendConnection | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<PublicLearnerSearchResult[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [searchSubmitted, setSearchSubmitted] = useState(false)
  const [searchBusyId, setSearchBusyId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [shareReviewersOpen, setShareReviewersOpen] = useState(false)
  const [shareableReviewers, setShareableReviewers] = useState<ShareableReviewer[]>([])
  const [shareableReviewersLoading, setShareableReviewersLoading] = useState(false)
  const [shareableReviewersError, setShareableReviewersError] = useState<string | null>(null)
  const [shareableReviewersRetry, setShareableReviewersRetry] = useState(0)
  const [selectedShareReviewerIds, setSelectedShareReviewerIds] = useState<string[]>([])
  const [selectedShareFolderId, setSelectedShareFolderId] = useState<string | null>(null)
  const [sharingReviewers, setSharingReviewers] = useState(false)
  const [activePanelTab, setActivePanelTab] = useState<'chats' | 'requests'>('chats')
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null)
  const [groups, setGroups] = useState<StudyGroup[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [groupMessages, setGroupMessages] = useState<StudyGroupMessage[]>([])
  const [groupMessagesLoading, setGroupMessagesLoading] = useState(false)
  const [groupMessageError, setGroupMessageError] = useState<string | null>(null)
  const [groupMessageRetry, setGroupMessageRetry] = useState(0)
  const [groupDraft, setGroupDraft] = useState('')
  const [sendingGroupMessage, setSendingGroupMessage] = useState(false)
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([])
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [messages, setMessages] = useState<FriendMessage[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [messageError, setMessageError] = useState<string | null>(null)
  const [messageRetry, setMessageRetry] = useState(0)
  const [messageDraft, setMessageDraft] = useState('')
  const [sendingMessage, setSendingMessage] = useState(false)
  const messageListRef = useRef<HTMLDivElement>(null)
  const selectedFriendIdRef = useRef(selectedFriendId)
  selectedFriendIdRef.current = selectedFriendId

  useEffect(() => {
    let active = true
    let fetching = false
    if (!profile?.id) {
      setLoading(false)
      return
    }

    const loadConnections = async (initial: boolean) => {
      if (fetching) return
      fetching = true
      if (initial) {
        setLoading(true)
        setError(null)
        setConnectionRefreshError(null)
      }

      try {
        const { data, error: resultError } = await supabase.rpc('get_friend_connections')
        if (resultError) throw new Error(resultError.message)
        if (active) {
          setConnections((data || []) as FriendConnection[])
          setConnectionRefreshError(null)
        }
      } catch (loadError) {
        if (active) {
          const message = loadError instanceof Error ? loadError.message : 'Could not refresh friend connections.'
          if (initial) setError(message)
          else setConnectionRefreshError(message)
        }
      } finally {
        fetching = false
        if (active && initial) setLoading(false)
      }
    }

    void loadConnections(true)
    const interval = window.setInterval(() => { void loadConnections(false) }, 10000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [profile?.id, retry])

  const incoming = connections.filter(connection => connection.direction === 'incoming')
  const outgoing = connections.filter(connection => connection.direction === 'outgoing')
  const friends = connections.filter(connection => connection.direction === 'friend')
  const selectedFriend = friends.find(friend => friend.user_id === selectedFriendId) || null
  const selectedGroup = groups.find(group => group.block_id === selectedGroupId) || null
  const shareableReviewerGroups = Array.from(
    shareableReviewers.reduce((grouped, reviewer) => {
      const key = reviewer.folderId || `subject:${reviewer.subject}`
      const group = grouped.get(key) || { name: reviewer.folderName, reviewers: [] as ShareableReviewer[] }
      group.reviewers.push(reviewer)
      grouped.set(key, group)
      return grouped
    }, new Map<string, { name: string; reviewers: ShareableReviewer[] }>()),
    ([id, group]) => ({ id, ...group }),
  )
  const selectedShareFolder = shareableReviewerGroups.find(folder => folder.id === selectedShareFolderId) || null

  useEffect(() => {
    if (!selectedFriendId && !selectedGroupId && friends.length > 0) setSelectedFriendId(friends[0].user_id)
    if (selectedFriendId && !friends.some(friend => friend.user_id === selectedFriendId)) {
      setSelectedFriendId(friends[0]?.user_id || null)
    }
  }, [connections, selectedFriendId, selectedGroupId])

  useEffect(() => {
    if (!profile?.id) return
    let active = true
    const loadGroups = async () => {
      const { data, error: groupsError } = await supabase.rpc('get_study_groups')
      if (groupsError) return
      if (active) setGroups((data || []) as StudyGroup[])
    }
    void loadGroups()
    const interval = window.setInterval(() => { void loadGroups() }, 10000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [profile?.id, retry])

  useEffect(() => {
    if (!profile?.id || !selectedGroupId) {
      setGroupMessages([])
      setGroupMessagesLoading(false)
      setGroupMessageError(null)
      return
    }

    let active = true
    let fetching = false
    const loadMessages = async (initial: boolean) => {
      if (fetching) return
      fetching = true
      if (initial) setGroupMessagesLoading(true)
      try {
        const { error: readError } = await supabase.rpc('mark_study_group_messages_read', {
          p_block_id: selectedGroupId,
        })
        if (readError) throw new Error(readError.message)
        const { data, error: resultError } = await supabase.rpc('get_study_group_messages', {
          p_block_id: selectedGroupId,
        })
        if (resultError) throw new Error(resultError.message)
        if (active) setGroupMessages((data || []) as StudyGroupMessage[])
      } catch (loadError) {
        if (active) setGroupMessageError(loadError instanceof Error ? loadError.message : 'Could not load group messages.')
      } finally {
        fetching = false
        if (active && initial) setGroupMessagesLoading(false)
      }
    }
    void loadMessages(true)
    const interval = window.setInterval(() => { void loadMessages(false) }, 5000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [profile?.id, selectedGroupId, groupMessageRetry])

  useEffect(() => {
    if (!profile?.id || !selectedFriendId) {
      setMessages([])
      setMessagesLoading(false)
      setMessageError(null)
      return
    }

    let active = true
    let fetching = false
    setMessageError(null)
    const loadMessages = async (initial: boolean) => {
      if (fetching) return
      fetching = true
      if (initial) setMessagesLoading(true)
      try {
        const { error: readError } = await supabase.rpc('mark_friend_messages_read', {
          p_friend_id: selectedFriendId,
        })
        if (readError) throw new Error(readError.message)
        const { data, error: resultError } = await supabase.rpc('get_friend_messages', {
          p_friend_id: selectedFriendId,
        })
        if (resultError) throw new Error(resultError.message)
        if (active) {
          setMessages((data || []) as FriendMessage[])
          setMessageError(null)
        }
      } catch (loadError) {
        if (active) setMessageError(loadError instanceof Error ? loadError.message : 'Could not load messages.')
      } finally {
        fetching = false
        if (active && initial) setMessagesLoading(false)
      }
    }

    void loadMessages(true)
    const interval = window.setInterval(() => { void loadMessages(false) }, 5000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [profile?.id, selectedFriendId, messageRetry])

  useEffect(() => {
    if (!shareReviewersOpen || !profile?.id) return

    let active = true
    setShareableReviewersLoading(true)
    setShareableReviewersError(null)
    setShareableReviewers([])
    void (async () => {
      try {
        const [materialsResult, foldersResult, flashcardsResult, practiceResult] = await Promise.all([
          supabase.from('review_materials').select('id,title,subject,subject_folder_id').eq('user_id', profile.id).eq('study_track', profile.track || 'board').order('created_at', { ascending: false }),
          supabase.from('user_subjects').select('id,name').eq('user_id', profile.id).eq('study_track', profile.track || 'board'),
          supabase.from('flashcards').select('material_id').eq('user_id', profile.id).eq('study_track', profile.track || 'board'),
          supabase.from('practice_items').select('material_id').eq('user_id', profile.id).eq('study_track', profile.track || 'board'),
        ])
        if (materialsResult.error) throw new Error(materialsResult.error.message)
        if (foldersResult.error) throw new Error(foldersResult.error.message)
        if (flashcardsResult.error) throw new Error(flashcardsResult.error.message)
        if (practiceResult.error) throw new Error(practiceResult.error.message)

        const folderNames = new Map((foldersResult.data || []).map(folder => [folder.id, folder.name]))
        const readyMaterialIds = new Set([
          ...(flashcardsResult.data || []).map(card => card.material_id),
          ...(practiceResult.data || []).map(item => item.material_id),
        ].filter((materialId): materialId is string => Boolean(materialId)))
        if (active) {
          setShareableReviewers(
            (materialsResult.data || [])
              .filter(material => readyMaterialIds.has(material.id))
              .map(material => ({
                id: material.id,
                title: material.title,
                subject: material.subject,
                folderId: material.subject_folder_id,
                folderName: material.subject_folder_id
                  ? folderNames.get(material.subject_folder_id) || material.subject
                  : material.subject,
              })),
          )
        }
      } catch (loadError) {
        if (active) {
          setShareableReviewersError(loadError instanceof Error ? loadError.message : 'Could not load reviewers to share.')
        }
      } finally {
        if (active) setShareableReviewersLoading(false)
      }
    })()
    return () => { active = false }
  }, [shareReviewersOpen, profile?.id, shareableReviewersRetry])

  useEffect(() => {
    const messageList = messageListRef.current
    if (messageList) messageList.scrollTop = messageList.scrollHeight
  }, [messages.length, messagesLoading, selectedFriendId, groupMessages.length, groupMessagesLoading, selectedGroupId])

  useEffect(() => {
    setMessageDraft('')
  }, [selectedFriendId])

  async function runConnectionAction(connection: FriendConnection, action: 'accept' | 'remove') {
    setBusyId(connection.friendship_id)
    try {
      const { error: actionError } = action === 'accept'
        ? await supabase.rpc('accept_friend_request', { p_friendship_id: connection.friendship_id })
        : await supabase.rpc('remove_friend_connection', { p_friendship_id: connection.friendship_id })
      if (actionError) throw new Error(actionError.message)
      setRemoveTarget(null)
      if (action === 'accept') {
        setActivePanelTab('chats')
      }
      setRetry(value => value + 1)
      addToast({
        type: 'success',
        title: action === 'accept' ? 'Friend request accepted' : 'Friend connection updated',
        message: action === 'accept' ? `${connection.display_name} is now your friend.` : 'The connection was removed.',
      })
    } catch (actionError) {
      addToast({
        type: 'error',
        title: 'Could not update friend connection',
        message: actionError instanceof Error ? actionError.message : 'Please try again.',
      })
    } finally {
      setBusyId(null)
    }
  }

  async function searchLearners(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = searchQuery.trim()
    setSearchSubmitted(true)
    setSearchResults([])
    setSearchError(null)
    if (query.length < 2) {
      setSearchError('Enter at least 2 characters to search.')
      return
    }

    setSearchLoading(true)
    try {
      const { data, error: resultError } = await supabase.rpc('search_public_learners', { p_query: query })
      if (resultError) throw new Error(resultError.message)
      setSearchResults((data || []) as PublicLearnerSearchResult[])
    } catch (searchError) {
      setSearchError(searchError instanceof Error ? searchError.message : 'Could not search learners.')
    } finally {
      setSearchLoading(false)
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = messageDraft.trim()
    const friendId = selectedFriendId
    if (!body || !friendId || sendingMessage) return

    setSendingMessage(true)
    setMessageError(null)
    try {
      const { data, error: resultError } = await supabase.rpc('send_friend_message', {
        p_friend_id: friendId,
        p_message: body,
      })
      if (resultError) throw new Error(resultError.message)
      const sent = Array.isArray(data) ? data[0] as FriendMessage | undefined : undefined
      if (!sent) throw new Error('The message could not be displayed. Refresh the conversation and try again.')
      if (selectedFriendIdRef.current === friendId) {
        setMessages(current => [...current, sent])
        setMessageDraft('')
      }
    } catch (sendError) {
      if (selectedFriendIdRef.current === friendId) {
        setMessageError(sendError instanceof Error ? sendError.message : 'Could not send this message.')
      }
    } finally {
      setSendingMessage(false)
    }
  }

  async function createStudyGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = groupName.trim()
    if (!name || creatingGroup) return
    setCreatingGroup(true)
    try {
      const { data, error: createError } = await supabase.rpc('create_study_group', {
        p_name: name,
        p_member_ids: selectedGroupMemberIds,
      })
      if (createError) throw new Error(createError.message)
      const blockId = data as string
      setCreateGroupOpen(false)
      setGroupName('')
      setSelectedGroupMemberIds([])
      setSelectedFriendId(null)
      setSelectedGroupId(blockId)
      setRetry(value => value + 1)
      addToast({
        type: 'success',
        title: 'Study group created',
        message: `${name} is ready for group chat.`,
      })
    } catch (createError) {
      addToast({
        type: 'error',
        title: 'Could not create group',
        message: createError instanceof Error ? createError.message : 'Please try again.',
      })
    } finally {
      setCreatingGroup(false)
    }
  }

  async function sendGroupMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = groupDraft.trim()
    const blockId = selectedGroupId
    if (!body || !blockId || sendingGroupMessage) return

    setSendingGroupMessage(true)
    setGroupMessageError(null)
    try {
      const { data, error: resultError } = await supabase.rpc('send_study_group_message', {
        p_block_id: blockId,
        p_message: body,
      })
      if (resultError) throw new Error(resultError.message)
      const sent = Array.isArray(data) ? data[0] as StudyGroupMessage | undefined : undefined
      if (!sent) throw new Error('The message could not be displayed. Refresh the group chat and try again.')
      setGroupMessages(current => [...current, sent])
      setGroupDraft('')
    } catch (sendError) {
      setGroupMessageError(sendError instanceof Error ? sendError.message : 'Could not send this message.')
    } finally {
      setSendingGroupMessage(false)
    }
  }

  async function shareSelectedReviewers() {
    if ((!selectedFriend && !selectedGroup) || selectedShareReviewerIds.length === 0 || sharingReviewers) return

    const friend = selectedFriend
    const group = selectedGroup
    setSharingReviewers(true)
    try {
      const { data, error: shareError } = group
        ? await supabase.rpc('share_reviewers_with_group', {
          p_material_ids: selectedShareReviewerIds,
          p_block_id: group.block_id,
        })
        : await supabase.rpc('share_reviewers_with_friend', {
          p_material_ids: selectedShareReviewerIds,
          p_friend_id: friend!.user_id,
        })
      if (shareError) throw new Error(shareError.message)
      const sharedCount = Number(data)
      if (!Number.isInteger(sharedCount) || sharedCount <= 0) {
        throw new Error('The reviewer copies could not be completed.')
      }

      addToast({
        type: 'success',
        title: 'Reviewers shared',
        message: group
          ? `${selectedShareReviewerIds.length} reviewer ${selectedShareReviewerIds.length === 1 ? 'deck was' : 'decks were'} sent to ${group.name}.`
          : `${sharedCount} reviewer ${sharedCount === 1 ? 'deck is' : 'decks are'} now in ${friend!.display_name}’s My Reviewers.`,
      })
      setShareReviewersOpen(false)
      setSelectedShareReviewerIds([])

      if (friend) {
        const notice = sharedCount === 1
          ? 'Shared a reviewer with you. Find it in My Reviewers.'
          : `Shared ${sharedCount} reviewers with you. Find them in My Reviewers.`
        try {
          const { error: noticeError } = await supabase.rpc('send_friend_message', {
            p_friend_id: friend.user_id,
            p_message: notice,
          })
          if (noticeError) throw new Error(noticeError.message)
        } catch (noticeError) {
          addToast({
            type: 'error',
            title: 'Reviewer shared, but chat notice failed',
            message: noticeError instanceof Error ? noticeError.message : 'Please send a chat message to let them know.',
          })
        }
      } else if (group) {
        await supabase.rpc('send_study_group_message', {
          p_block_id: group.block_id,
          p_message: `Shared ${selectedShareReviewerIds.length === 1 ? 'a reviewer' : `${selectedShareReviewerIds.length} reviewers`} with the group.`,
        })
      }
    } catch (shareError) {
      addToast({
        type: 'error',
        title: 'Could not share reviewer',
        message: shareError instanceof Error ? shareError.message : 'Please try again.',
      })
    } finally {
      setSharingReviewers(false)
    }
  }

  async function runSearchFriendAction(learner: PublicLearnerSearchResult, action: 'send' | 'accept' | 'decline') {
    setSearchBusyId(learner.user_id)
    try {
      let result
      if (action === 'send') {
        result = await supabase.rpc('send_friend_request', { p_user_id: learner.user_id })
      } else {
        if (!learner.friendship_id) throw new Error('Friend request could not be updated.')
        result = action === 'accept'
          ? await supabase.rpc('accept_friend_request', { p_friendship_id: learner.friendship_id })
          : await supabase.rpc('remove_friend_connection', { p_friendship_id: learner.friendship_id })
      }
      if (result.error) throw new Error(result.error.message)

      const friendshipStatus = action === 'send' ? 'outgoing_pending' : action === 'accept' ? 'friends' : 'none'
      setSearchResults(current => current.map(result => result.user_id === learner.user_id
        ? {
          ...result,
          friendship_id: action === 'send' ? null : action === 'decline' ? null : result.friendship_id,
          friendship_status: friendshipStatus,
        }
        : result))
      setRetry(value => value + 1)
      addToast({
        type: 'success',
        title: action === 'send' ? 'Friend request sent' : action === 'accept' ? 'Friend request accepted' : 'Friend request declined',
        message: action === 'send' ? `Your request was sent to ${learner.display_name}.` : undefined,
      })
    } catch (actionError) {
      addToast({
        type: 'error',
        title: 'Could not update friend request',
        message: actionError instanceof Error ? actionError.message : 'Please try again.',
      })
    } finally {
      setSearchBusyId(null)
    }
  }

  function renderConnection(connection: FriendConnection) {
    const initials = connection.display_name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase()
    return (
      <li className="social-person-row" key={connection.friendship_id}>
        <ProfileAvatar
          className="social-person-avatar"
          avatarId={connection.avatar_id}
          avatarPath={connection.avatar_path}
          avatarBorderId={connection.avatar_border}
          initials={initials}
        />
        <div className="social-person-copy">
          <strong>{connection.display_name}</strong>
          <span>Level {connection.level}</span>
        </div>
        {connection.direction === 'incoming' ? (
          <div className="social-person-actions">
            <Button
              variant="primary"
              size="sm"
              leftIcon="check"
              loading={busyId === connection.friendship_id}
              onClick={() => void runConnectionAction(connection, 'accept')}
            >
              Accept
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busyId === connection.friendship_id}
              onClick={() => void runConnectionAction(connection, 'remove')}
            >
              Decline
            </Button>
          </div>
        ) : connection.direction === 'outgoing' ? (
          <div className="social-person-actions">
            <span className="social-pending-label">Request sent</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={busyId === connection.friendship_id}
              onClick={() => void runConnectionAction(connection, 'remove')}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <div className="social-person-actions">
            <span className="social-friend-label"><Icon name="check-circle" size={15} aria-hidden="true" /> Friend</span>
            <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(connection)}>
              Remove
            </Button>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="container workspace-page friends-page">
      <WorkspacePageHeader
        eyebrow="YOUR WORKSPACE"
        index="FRIENDS"
        title="Friends"
        description="Chat privately with friends, create study groups, and manage friend requests."
        action={(
          <div className="friends-header-actions">
            <Button variant="secondary" leftIcon="users" onClick={() => {
              setGroupName('')
              setSelectedGroupMemberIds([])
              setCreateGroupOpen(true)
            }}>Create group</Button>
            <Button variant="secondary" leftIcon="search" onClick={() => setSearchOpen(true)}>Find learners</Button>
          </div>
        )}
      />

      {connectionRefreshError && (
        <div className="friends-sync-status" role="alert">
          <span>Could not refresh friend requests: {connectionRefreshError}</span>
          <Button variant="secondary" size="sm" onClick={() => setRetry(value => value + 1)}>Retry</Button>
        </div>
      )}

      {loading ? (
        <div className="social-status" role="status">Loading your friend connections…</div>
      ) : error ? (
        <div className="social-status social-error" role="alert">
          <span>Could not load friends: {error}</span>
          <Button variant="secondary" leftIcon="refresh-cw" onClick={() => setRetry(value => value + 1)}>Try again</Button>
        </div>
      ) : (
        <div className="friends-messenger">
          <aside className="friends-messenger-sidebar" aria-label="Friends and requests">
            <header className="friends-panel-heading">
              <div>
                <h2>Messages</h2>
                <span>{friends.length} {friends.length === 1 ? 'friend' : 'friends'}</span>
              </div>
            </header>
            <div className="friends-panel-tabs" role="group" aria-label="Friends panel">
              <button
                type="button"
                aria-pressed={activePanelTab === 'chats'}
                className={activePanelTab === 'chats' ? 'is-active' : ''}
                onClick={() => setActivePanelTab('chats')}
              >
                Chats
              </button>
              <button
                type="button"
                aria-pressed={activePanelTab === 'requests'}
                className={activePanelTab === 'requests' ? 'is-active' : ''}
                onClick={() => setActivePanelTab('requests')}
              >
                Requests
                {incoming.length > 0 && <span className="friends-request-count">{incoming.length}</span>}
              </button>
            </div>
            <div className="friends-panel-list">
              {activePanelTab === 'chats' ? (
                <div className="friends-chat-sections">
                  <section aria-label="Study groups">
                    <div className="friends-chat-section-heading">
                      <strong>Study groups</strong>
                      <button type="button" onClick={() => setCreateGroupOpen(true)} aria-label="Create study group">+</button>
                    </div>
                    {groups.length ? (
                      <ul className="friends-conversation-list" aria-label="Study groups">
                        {groups.map(group => (
                          <li key={group.block_id}>
                            <button
                              type="button"
                              className={`friends-conversation${selectedGroupId === group.block_id ? ' is-active' : ''}`}
                              aria-current={selectedGroupId === group.block_id ? 'true' : undefined}
                              onClick={() => {
                                setSelectedFriendId(null)
                                setSelectedGroupId(group.block_id)
                              }}
                            >
                              <span className="friends-group-avatar" aria-hidden="true"><Icon name="users" size={18} /></span>
                              <span className="friends-conversation-copy">
                                <strong>{group.name}</strong>
                                <span>{group.member_count} {group.member_count === 1 ? 'member' : 'members'}</span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="friends-chat-section-empty">No study groups yet.</p>
                    )}
                  </section>
                  {friends.length ? (
                    <section aria-label="Private chats">
                      <div className="friends-chat-section-heading"><strong>Direct messages</strong></div>
                      <ul className="friends-conversation-list" aria-label="Friends">
                        {friends.map(friend => {
                          const initials = friend.display_name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase()
                          return (
                            <li key={friend.friendship_id}>
                              <button
                                type="button"
                                className={`friends-conversation${selectedFriendId === friend.user_id ? ' is-active' : ''}`}
                                aria-current={selectedFriendId === friend.user_id ? 'true' : undefined}
                                onClick={() => {
                                  setSelectedGroupId(null)
                                  setSelectedFriendId(friend.user_id)
                                }}
                              >
                                <ProfileAvatar
                                  className="social-person-avatar"
                                  avatarId={friend.avatar_id}
                                  avatarPath={friend.avatar_path}
                                  avatarBorderId={friend.avatar_border}
                                  initials={initials}
                                />
                                <span className="friends-conversation-copy">
                                  <strong>{friend.display_name}</strong>
                                  <span className="friends-presence-label">
                                    <span className={`friends-presence-dot${friend.is_online ? ' is-online' : ''}`} aria-hidden="true" />
                                    {friend.is_online ? 'Online' : 'Offline'} · Level {friend.level}
                                  </span>
                                </span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  ) : (
                    <div className="social-empty-state friends-panel-empty">
                      <Icon name="users" size={26} aria-hidden="true" />
                      <strong>No friends yet</strong>
                      <span>Add a learner to start a private chat.</span>
                      <Button variant="ghost" size="sm" onClick={() => navigate('/leaderboard')}>Browse leaderboards</Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="friends-request-list">
                  <h3>Received <span>{incoming.length}</span></h3>
                  {incoming.length ? (
                    <ul className="social-person-list">{incoming.map(renderConnection)}</ul>
                  ) : <p className="social-empty">No incoming requests.</p>}
                  <h3>Sent <span>{outgoing.length}</span></h3>
                  {outgoing.length ? (
                    <ul className="social-person-list">{outgoing.map(renderConnection)}</ul>
                  ) : <p className="social-empty">No pending sent requests.</p>}
                </div>
              )}
            </div>
          </aside>

          <section className="friends-chat-panel" aria-label="Chat conversation">
            {selectedGroup ? (
              <>
                <header className="friends-chat-header">
                  <span className="friends-group-avatar friends-group-avatar--header" aria-hidden="true"><Icon name="users" size={20} /></span>
                  <div>
                    <strong>{selectedGroup.name}</strong>
                    <span>{selectedGroup.member_count} {selectedGroup.member_count === 1 ? 'member' : 'members'} · Study group</span>
                  </div>
                </header>
                <div className="friends-message-list" ref={messageListRef} aria-live="polite" aria-label={`Messages in ${selectedGroup.name}`}>
                  {groupMessagesLoading ? (
                    <p className="friends-chat-status" role="status">Loading group conversation…</p>
                  ) : groupMessages.length ? (
                    groupMessages.map(message => {
                      const ownMessage = message.sender_id === profile?.id
                      return (
                        <div className={`friends-message${ownMessage ? ' is-own' : ''}`} key={message.message_id}>
                          <p>{message.body}</p>
                          <time dateTime={message.created_at}>
                            {new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </time>
                        </div>
                      )
                    })
                  ) : (
                    <div className="social-empty-state friends-chat-empty">
                      <Icon name="users" size={27} aria-hidden="true" />
                      <strong>Start the group conversation</strong>
                      <span>Send a message or share a reviewer with everyone in {selectedGroup.name}.</span>
                    </div>
                  )}
                  {groupMessageError && (
                    <div className="friends-message-error" role="alert">
                      <span>{groupMessageError}</span>
                      <Button variant="ghost" size="sm" onClick={() => setGroupMessageRetry(value => value + 1)}>Retry</Button>
                    </div>
                  )}
                </div>
                <form className="friends-message-composer" onSubmit={event => void sendGroupMessage(event)}>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Share reviewer"
                    title="Share reviewer"
                    leftIcon="plus"
                    onClick={() => {
                      setSelectedShareReviewerIds([])
                      setSelectedShareFolderId(null)
                      setShareReviewersOpen(true)
                    }}
                  />
                  <Textarea
                    aria-label="Group message"
                    value={groupDraft}
                    onChange={event => setGroupDraft(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault()
                        event.currentTarget.form?.requestSubmit()
                      }
                    }}
                    placeholder={`Message ${selectedGroup.name}`}
                    maxLength={2000}
                    rows={2}
                    fullWidth
                    disabled={sendingGroupMessage}
                    style={{ minHeight: 48, maxHeight: 120, resize: 'vertical' }}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    aria-label="Send group message"
                    leftIcon="arrow-right"
                    loading={sendingGroupMessage}
                    disabled={!groupDraft.trim()}
                  />
                </form>
              </>
            ) : selectedFriend ? (
              <>
                <header className="friends-chat-header">
                  <ProfileAvatar
                    className="social-person-avatar"
                    avatarId={selectedFriend.avatar_id}
                    avatarPath={selectedFriend.avatar_path}
                    avatarBorderId={selectedFriend.avatar_border}
                    initials={selectedFriend.display_name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase()}
                  />
                  <div>
                    <strong>{selectedFriend.display_name}</strong>
                    <span className="friends-presence-label">
                      <span className={`friends-presence-dot${selectedFriend.is_online ? ' is-online' : ''}`} aria-hidden="true" />
                      {selectedFriend.is_online ? 'Online' : 'Offline'} · Level {selectedFriend.level}
                    </span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(selectedFriend)}>Remove friend</Button>
                </header>
                <div className="friends-message-list" ref={messageListRef} aria-live="polite" aria-label={`Messages with ${selectedFriend.display_name}`}>
                  {messagesLoading ? (
                    <p className="friends-chat-status" role="status">Loading conversation…</p>
                  ) : messages.length ? (
                    messages.map(message => {
                      const ownMessage = message.sender_id === profile?.id
                      return (
                        <div className={`friends-message${ownMessage ? ' is-own' : ''}`} key={message.message_id}>
                          <p>{message.body}</p>
                          <time dateTime={message.created_at}>
                            {new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </time>
                        </div>
                      )
                    })
                  ) : (
                    <div className="social-empty-state friends-chat-empty">
                      <Icon name="comment" size={27} aria-hidden="true" />
                      <strong>Start the conversation</strong>
                      <span>Messages are private between you and {selectedFriend.display_name}.</span>
                    </div>
                  )}
                  {messageError && (
                    <div className="friends-message-error" role="alert">
                      <span>{messageError}</span>
                      <Button variant="ghost" size="sm" onClick={() => setMessageRetry(value => value + 1)}>Retry</Button>
                    </div>
                  )}
                </div>
                <form className="friends-message-composer" onSubmit={event => void sendMessage(event)}>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Share reviewer"
                    title="Share reviewer"
                    leftIcon="plus"
                    onClick={() => {
                      setSelectedShareReviewerIds([])
                      setSelectedShareFolderId(null)
                      setShareReviewersOpen(true)
                    }}
                  />
                  <Textarea
                    aria-label="Message"
                    value={messageDraft}
                    onChange={event => setMessageDraft(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault()
                        event.currentTarget.form?.requestSubmit()
                      }
                    }}
                    placeholder={`Message ${selectedFriend.display_name}`}
                    maxLength={2000}
                    rows={2}
                    fullWidth
                    disabled={sendingMessage}
                    style={{ minHeight: 48, maxHeight: 120, resize: 'vertical' }}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    aria-label="Send message"
                    leftIcon="arrow-right"
                    loading={sendingMessage}
                    disabled={!messageDraft.trim()}
                  />
                </form>
              </>
            ) : (
              <div className="social-empty-state friends-chat-empty">
                <Icon name="comment" size={30} aria-hidden="true" />
                <strong>Select a friend to chat</strong>
                <span>Your conversations with friends will appear here.</span>
              </div>
            )}
          </section>
        </div>
      )}

      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Find learners"
        size="md"
      >
        <Card variant="elevated" className="friends-search-card">
          <CardContent>
            <h2>Find friends</h2>
            <p className="friends-search-description">Search by name or user ID to connect with other learners.</p>
            <form className="friends-search-form" onSubmit={event => void searchLearners(event)}>
              <Input
                type="search"
                label="Learner name or user ID"
                leftIcon="search"
                fullWidth
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Enter a name or ID"
                hint="Names need 2+ characters; user ID prefixes need 6+."
              />
              <Button type="submit" leftIcon="search" loading={searchLoading}>Search</Button>
            </form>
            {searchError && <p className="friends-search-message social-error" role="alert">{searchError}</p>}
            {searchLoading && <p className="friends-search-message" role="status">Searching learners…</p>}
            {searchSubmitted && !searchLoading && !searchError && searchResults.length === 0 && (
              <p className="friends-search-message" role="status">No learners found. Try another name or user ID.</p>
            )}
            {searchResults.length > 0 && (
              <ul className="social-person-list friends-search-results" aria-label="Learner search results">
                {searchResults.map(learner => {
                  const initials = learner.display_name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase()
                  const isBusy = searchBusyId === learner.user_id
                  return (
                    <li className="social-person-row" key={learner.user_id}>
                      <ProfileAvatar
                        className="social-person-avatar"
                        avatarId={learner.avatar_id}
                        avatarPath={learner.avatar_path}
                        avatarBorderId={learner.avatar_border}
                        initials={initials}
                      />
                      <div className="social-person-copy">
                        <strong>{learner.display_name}</strong>
                        <span>Level {learner.level}</span>
                        <span className="social-user-id" title={learner.user_id}>ID: {learner.user_id}</span>
                      </div>
                      <div className="social-person-actions">
                        {learner.friendship_status === 'none' ? (
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon="user"
                            loading={isBusy}
                            onClick={() => void runSearchFriendAction(learner, 'send')}
                          >
                            Add friend
                          </Button>
                        ) : learner.friendship_status === 'incoming_pending' ? (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              leftIcon="check"
                              loading={isBusy}
                              onClick={() => void runSearchFriendAction(learner, 'accept')}
                            >
                              Accept
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void runSearchFriendAction(learner, 'decline')}
                            >
                              Decline
                            </Button>
                          </>
                        ) : (
                          <span className={learner.friendship_status === 'friends' ? 'social-friend-label' : 'social-pending-label'}>
                            {learner.friendship_status === 'friends' ? 'Friend' : learner.friendship_status === 'self' ? 'You' : 'Request sent'}
                          </span>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </Modal>

      <Modal
        open={createGroupOpen}
        onClose={() => { if (!creatingGroup) setCreateGroupOpen(false) }}
        title="Create study group"
        description="Choose friends to add to a private group chat."
        size="md"
        closeOnOverlayClick={!creatingGroup}
        closeOnEscape={!creatingGroup}
        footer={(
          <div className="social-modal-actions">
            <Button variant="secondary" onClick={() => setCreateGroupOpen(false)} disabled={creatingGroup}>Cancel</Button>
            <Button type="submit" form="friends-create-group-form" variant="primary" leftIcon="users" loading={creatingGroup} disabled={!groupName.trim()}>
              Create group
            </Button>
          </div>
        )}
      >
        <form id="friends-create-group-form" className="friends-create-group-form" onSubmit={event => void createStudyGroup(event)}>
          <Input
            label="Group name"
            value={groupName}
            onChange={event => setGroupName(event.target.value)}
            placeholder="e.g. PhLE Study Circle"
            maxLength={80}
            fullWidth
          />
          <div className="friends-create-group-members">
            <strong>Add friends</strong>
            {friends.length ? (
              <ul aria-label="Friends to add">
                {friends.map(friend => (
                  <li key={friend.friendship_id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selectedGroupMemberIds.includes(friend.user_id)}
                        onChange={event => setSelectedGroupMemberIds(current => event.target.checked
                          ? [...current, friend.user_id]
                          : current.filter(userId => userId !== friend.user_id))}
                      />
                      <span>{friend.display_name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No accepted friends are available yet.</p>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={shareReviewersOpen}
        onClose={() => { if (!sharingReviewers) setShareReviewersOpen(false) }}
        title={selectedGroup ? `Share reviewers with ${selectedGroup.name}` : selectedFriend ? `Share reviewers with ${selectedFriend.display_name}` : 'Share reviewers'}
        description={selectedGroup
          ? 'Check a subject folder to share all its decks, or open it to choose specific decks for every group member.'
          : 'Check a subject folder to share all its decks, or open it to choose specific decks. Uploaded files and source text are not shared.'}
        size="md"
        closeOnOverlayClick={!sharingReviewers}
        closeOnEscape={!sharingReviewers}
        footer={(
          <div className="social-modal-actions">
            <Button variant="secondary" onClick={() => setShareReviewersOpen(false)} disabled={sharingReviewers}>Cancel</Button>
            <Button
              variant="primary"
              leftIcon="share"
              loading={sharingReviewers}
              disabled={!selectedShareReviewerIds.length || (!selectedFriend && !selectedGroup)}
              onClick={() => void shareSelectedReviewers()}
            >
              Share {selectedShareReviewerIds.length ? `(${selectedShareReviewerIds.length})` : ''}
            </Button>
          </div>
        )}
      >
        {shareableReviewersLoading ? (
          <div className="social-status" role="status">Loading your reviewers…</div>
        ) : shareableReviewersError ? (
          <div className="social-status social-error" role="alert">
            <span>Could not load reviewers: {shareableReviewersError}</span>
            <Button variant="secondary" size="sm" onClick={() => setShareableReviewersRetry(value => value + 1)}>Try again</Button>
          </div>
        ) : shareableReviewers.length === 0 ? (
          <div className="social-empty-state">
            <Icon name="book-open" size={28} aria-hidden="true" />
            <strong>No generated reviewers to share yet.</strong>
            <span>Generate flashcards or practice questions for a reviewer first.</span>
            <Button variant="outline" onClick={() => { setShareReviewersOpen(false); navigate('/reviewers') }}>Open My Reviewers</Button>
          </div>
        ) : (
          selectedShareFolder ? (
            <div className="friends-share-folder-view">
              <button
                type="button"
                className="friends-share-folder-back"
                onClick={() => setSelectedShareFolderId(null)}
              >
                <Icon name="chevron-left" size={16} />
                Subject folders
              </button>
              <div className="friends-share-folder-title">
                <Icon name="folder" size={19} aria-hidden="true" />
                <div>
                  <strong>{selectedShareFolder.name}</strong>
                  <span>Select the decks you want to share.</span>
                </div>
              </div>
              <ul className="friends-share-reviewer-list" aria-label={`${selectedShareFolder.name} study decks`}>
                {selectedShareFolder.reviewers.map(reviewer => (
                  <li key={reviewer.id}>
                    <label className="friends-share-reviewer">
                      <input
                        type="checkbox"
                        checked={selectedShareReviewerIds.includes(reviewer.id)}
                        disabled={sharingReviewers}
                        onChange={() => setSelectedShareReviewerIds(current => current.includes(reviewer.id)
                          ? current.filter(id => id !== reviewer.id)
                          : [...current, reviewer.id])}
                      />
                      <span>
                        <strong>{reviewer.title}</strong>
                        {reviewer.folderId && reviewer.subject !== selectedShareFolder.name && <small>{reviewer.subject}</small>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul className="friends-share-folder-list" aria-label="Subject folders">
              {shareableReviewerGroups.map(folder => {
                const reviewerIds = folder.reviewers.map(reviewer => reviewer.id)
                const selectedCount = reviewerIds.filter(id => selectedShareReviewerIds.includes(id)).length
                const allSelected = selectedCount === reviewerIds.length
                return (
                  <li className="friends-share-folder" key={folder.id}>
                    <label className="friends-share-folder-select" aria-label={`Select all decks in ${folder.name}`}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={element => { if (element) element.indeterminate = selectedCount > 0 && !allSelected }}
                        disabled={sharingReviewers}
                        onChange={event => setSelectedShareReviewerIds(current => event.target.checked
                          ? Array.from(new Set([...current, ...reviewerIds]))
                          : current.filter(id => !reviewerIds.includes(id)))}
                      />
                    </label>
                    <button
                      type="button"
                      className="friends-share-folder-open"
                      onClick={() => setSelectedShareFolderId(folder.id)}
                      aria-label={`Open ${folder.name} subject folder`}
                    >
                      <Icon name="folder" size={18} aria-hidden="true" />
                      <span className="friends-share-folder-copy"><strong>{folder.name}</strong><small>{reviewerIds.length} {reviewerIds.length === 1 ? 'deck' : 'decks'}</small></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )
        )}
      </Modal>

      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title="Remove this friend?"
        description={removeTarget ? `You and ${removeTarget.display_name} will no longer be able to chat or share reviewer decks.` : undefined}
        size="sm"
        footer={(
          <div className="social-modal-actions">
            <Button variant="secondary" onClick={() => setRemoveTarget(null)} disabled={busyId !== null}>Cancel</Button>
            {removeTarget && (
              <Button
                variant="danger"
                loading={busyId === removeTarget.friendship_id}
                onClick={() => void runConnectionAction(removeTarget, 'remove')}
              >
                Remove friend
              </Button>
            )}
          </div>
        )}
      >
        <p>They’ll no longer appear in your share list. Previously received reviewer copies stay in each person’s library.</p>
      </Modal>
    </div>
  )
}
