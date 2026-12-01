import { StatusBar } from 'expo-status-bar';
import { LobbyScreen } from './src/components/LobbyScreen';
import { RoleSelectionScreen } from './src/components/RoleSelectionScreen';
import { StageScreen } from './src/components/StageScreen';
import { useTheaterSession } from './src/hooks/useTheaterSession';

export default function App() {
  const session = useTheaterSession();

  if (!session.isJoined || !session.playData) {
    return (
      <>
        <StatusBar style="light" />
        <LobbyScreen
          host={session.host}
          roomId={session.roomId}
          playerName={session.playerName}
          apiHealth={session.apiHealth}
          iaHealth={session.iaHealth}
          isConnecting={session.isConnecting}
          connectionError={session.connectionError}
          onRefreshHealth={session.checkServicesHealth}
          onJoin={session.connectToRoom}
        />
      </>
    );
  }

  if (!session.myCharacter) {
    return (
      <>
        <StatusBar style="light" />
        <RoleSelectionScreen
          roomId={session.roomId}
          playData={session.playData}
          takenRoles={session.takenRoles}
          roleOwners={session.roleOwners}
          connectedCount={session.connectedCount}
          roleError={session.roleError}
          onChooseRole={session.chooseRole}
          onEnterSpectator={session.enterAsSpectator}
          onLeaveRoom={session.disconnectFromRoom}
        />
      </>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <StageScreen
        roomId={session.roomId}
        playData={session.playData}
        currentLineIndex={session.currentLineIndex}
        takenRoles={session.takenRoles}
        roleOwners={session.roleOwners}
        connectedCount={session.connectedCount}
        myCharacter={session.myCharacter}
        endpoints={session.endpoints}
        iaHealth={session.iaHealth}
        onNextLine={session.nextLine}
        onPreviousLine={session.previousLine}
        onResetRoom={session.resetRoom}
        onChangeRole={session.releaseRoleAndReturnToCasting}
      />
    </>
  );
}