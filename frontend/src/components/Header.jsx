// web/src/components/Header.jsx
import React from 'react';
import { AppBar, Toolbar, Typography, Avatar, Box } from '@mui/material';
import { AccountCircle } from '@mui/icons-material';
import { Menu as MenuIcon } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import NotificationSystem from './NotificationSystem';
import NotificationSystemStaff from './NotificationSystemStaff';
import NotificationSystemPatient from './NotificationSystemPatient';
import logoImage from '../assets/logowoname.png';
import { API_BASE_URL } from '../config/api';

const Logo = () => (
  <img
    src={logoImage}
    alt="My Hub Cares Logo"
    style={{
      height: '40px',
      width: 'auto',
      marginRight: '10px',
      objectFit: 'contain',
    }}
  />
);

// Map paths to display names
const pathNames = {
  '/dashboard': 'Dashboard',
  '/patient': 'Patients',
  '/patients': 'Patients',
  '/appointments': 'Appointments',
  '/notifications': 'Notifications',
  '/settings': 'Settings',
  '/profile': 'Profile',
};

const getInitials = (name) => {
  if (!name) return '';
  const parts = name.trim().split(' ');
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
};

const Header = ({ socket }) => {
  const [anchorEl, setAnchorEl] = React.useState(null);
  const [userRole, setUserRole] = React.useState(null);
  const [userName, setUserName] = React.useState('');
  const location = useLocation();
  const navigate = useNavigate();

  // Get user info from localStorage and refresh role from backend
  React.useEffect(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');

    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        setUserRole(user.role);
        setUserName(user.full_name || user.username || user.email || '');

        // Fetch latest user details (including role) from backend
        if (user.user_id && token) {
          (async () => {
            try {
              const res = await fetch(`${API_BASE_URL}/users/${user.user_id}`, {
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
              });

              const data = await res.json();
              if (res.ok && data.success && data.user) {
                setUserRole(data.user.role || user.role);
                setUserName(
                  data.user.full_name ||
                    data.user.username ||
                    data.user.email ||
                    user.full_name ||
                    user.username ||
                    user.email ||
                    ''
                );
              }
            } catch (err) {
              console.error('Error fetching user details in Header:', err);
            }
          })();
        }
      } catch (e) {
        console.error('Error parsing user data:', e);
      }
    }
  }, []);

  return (
    <AppBar
      position="fixed"
      sx={{
        zIndex: (theme) => theme.zIndex.drawer + 1,
        backgroundColor: '#ffffff',
        color: '#B82132',
        boxShadow: '0px 1px 3px rgba(0, 0, 0, 0.1)',
      }}
    >
      <Toolbar>
        <Box sx={{ display: 'flex', alignItems: 'center', flexGrow: 1 }}>
          <Logo />
          <Typography
            variant="h6"
            noWrap
            component="div"
            sx={{
              lineHeight: '40px', // Match the height of the logo for vertical alignment
            }}
          >
            My Hub Cares
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {userRole === 'patient' ? (
            <NotificationSystemPatient socket={socket} />
          ) : (
            <NotificationSystemStaff socket={socket} />
          )}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mr: 1,
              gap: 1.5,
            }}
          >
            <Avatar
              sx={{
                bgcolor: '#D84040',
                width: 36,
                height: 36,
                fontSize: 14,
              }}
            >
              {userName ? getInitials(userName) : <AccountCircle fontSize="small" />}
            </Avatar>
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                justifyContent: 'center',
              }}
            >
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  color: '#111827',
                  maxWidth: 140,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {userName || 'Guest'}
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  mt: 0.2,
                  fontWeight: 500,
                  textTransform: 'capitalize',
                  color: '#4B5563',
                }}
              >
                {userRole || 'guest'}
              </Typography>
            </Box>
          </Box>
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default Header;
