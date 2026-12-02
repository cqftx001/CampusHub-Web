import { Link, NavLink } from "react-router";
import { useAuth } from "../../auth/AuthContext";
import { useChat } from "../../realtime/ChatProvider";

interface AppHeaderProps {
  subtitle: string;
}

/** Shared top bar for signed-in pages: marketplace, orders, and messages. */
export function AppHeader({ subtitle }: AppHeaderProps) {
  const { logout } = useAuth();

  return (
    <header className="market-header">
      <Link className="market-brand" to="/marketplace">
        <span className="market-brand-mark">C</span>

        <span>
          CampusHub
          <small>{subtitle}</small>
        </span>
      </Link>

      <nav className="market-account">
        <AppNavLinks />

        <button
          type="button"
          className="header-action"
          onClick={() => void logout()}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}

/** Links shared by every signed-in header, including the unread-message dot. */
export function AppNavLinks() {
  const { unreadConversationIds } = useChat();
  const hasUnread = unreadConversationIds.size > 0;

  return (
    <>
      <NavLink className="header-action" to="/marketplace" end>
        Browse
      </NavLink>

      <NavLink className="header-action" to="/marketplace/mine">
        My listings
      </NavLink>

      <NavLink className="header-action" to="/orders">
        Orders
      </NavLink>

      <NavLink className="header-action header-messages" to="/messages">
        Messages
        {hasUnread && (
          <span className="unread-dot" aria-label="Unread messages" />
        )}
      </NavLink>

      <NavLink className="header-action" to="/assistant">
        Assistant
      </NavLink>
    </>
  );
}
