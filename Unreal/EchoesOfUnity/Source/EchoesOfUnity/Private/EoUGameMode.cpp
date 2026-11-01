#include "EoUGameMode.h"
#include "EoUCharacter.h"
AEoUGameMode::AEoUGameMode()
{
    DefaultPawnClass = AEoUCharacter::StaticClass();
}
