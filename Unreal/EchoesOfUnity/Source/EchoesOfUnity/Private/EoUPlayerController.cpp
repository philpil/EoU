#include "EoUPlayerController.h"
#include "Components/InputComponent.h"
#include "Blueprint/UserWidget.h"
void AEoUPlayerController::SetupInputComponent()
{
    Super::SetupInputComponent();
    InputComponent->BindAction(TEXT("PauseMenu"), IE_Pressed, this, &AEoUPlayerController::TogglePauseMenu).bExecuteWhenPaused = true;
}
void AEoUPlayerController::TogglePauseMenu()
{
    bMenuOpen = !bMenuOpen;
    SetPause(bMenuOpen);
    bShowMouseCursor = bMenuOpen;
    FInputModeGameAndUI Mixed;
    FInputModeGameOnly GameOnly;
    if (bMenuOpen) SetInputMode(Mixed);
    else SetInputMode(GameOnly);
}
